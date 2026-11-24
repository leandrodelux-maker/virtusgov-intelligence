"""SICONFI com respostas REAIS (fixtures com proveniência) servidas por transporte simulado."""

import copy
import json
from collections.abc import Iterator
from decimal import Decimal
from pathlib import Path
from typing import Any

import httpx2
import pytest
from sqlalchemy import Engine, text

from tests.db.cenarios import Cenario, entrar
from tests.db.conftest import limpar_dados_publicos
from virtusgov.ingestion import core, siconfi
from virtusgov.ingestion.http import RespostaInvalida

FIX = Path(__file__).resolve().parents[1] / "fixtures" / "siconfi"
RREO = json.loads((FIX / "rreo-5213400-2024-p6-anexo01.json").read_text(encoding="utf-8"))
EXTRATO = json.loads((FIX / "extrato-5213400-2024.json").read_text(encoding="utf-8"))
CONTA = "ReceitasExcetoIntraOrcamentarias"


def _cliente(rreo: dict[str, Any]) -> Any:
    def handler(req: httpx2.Request) -> httpx2.Response:
        corpo = EXTRATO if req.url.path.endswith("/extrato_entregas") else rreo
        return httpx2.Response(200, content=json.dumps(corpo).encode())

    with_env = core.Fonte(
        id=None,
        code=siconfi.SOURCE_CODE,  # type: ignore[arg-type]
        base_url="https://apidatalake.tesouro.gov.br/ords/cdwhprd/siconfi/tt",
        status="ativo",
        min_interval_ms=100,
    )
    return siconfi.build_client(
        with_env, transport=httpx2.MockTransport(handler), sleep=lambda _: None
    )


@pytest.fixture
def com_moipora(ingestion_engine: Engine, admin_engine: Engine) -> Iterator[Engine]:
    limpar_dados_publicos(admin_engine)
    with admin_engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO public_data.states (code, acronym, name, region_code, "
                "region_acronym, region_name) VALUES ('52','GO','Goiás','5','CO',"
                "'Centro-Oeste')"
            )
        )
        c.execute(
            text(
                "INSERT INTO public_data.municipalities (code_ibge, name, "
                "name_normalized, state_code) VALUES ('5213400','Moiporá','moipora','52')"
            )
        )
    yield ingestion_engine


def _sync(engine: Engine, rreo: dict[str, Any] = RREO) -> Any:
    return siconfi.sincronizar_rreo(
        engine,
        _cliente(rreo),
        municipio_ibge="5213400",
        exercicio=2024,
        periodo=6,
        anexo="RREO-Anexo 01",
    )


def test_unidades_per_capita_e_cobertura(com_moipora: Engine, cenario: Cenario) -> None:
    contagem = _sync(com_moipora)
    assert contagem.novos == 283
    client = cenario.client()
    entrar(client, cenario.leitor_a.email)
    r = client.get(
        "/api/v1/fiscal/rreo",
        params={"municipio_ibge": "5213400", "exercicio": 2024, "conta": CONTA},
    ).json()
    obs = {o["coluna"]: o for o in r["observacoes"]}
    prev = obs["PREVISÃO INICIAL"]
    assert prev["unidade"] == "BRL" and prev["populacao"] == 1701
    esperado = (Decimal(prev["valor"]) / 1701).quantize(Decimal("0.01"))
    assert Decimal(prev["per_capita"]) == esperado
    pct = next(o for o in r["observacoes"] if "%" in o["coluna"])
    assert pct["unidade"] == "percentual" and pct["per_capita"] is None
    assert pct["motivo_sem_per_capita"] == "unidade percentual"
    assert len(r["entregas"]) == len(EXTRATO["items"])
    assert "mesmo exercício" in r["formula"]


def test_republicacao_gera_nova_versao(com_moipora: Engine, admin_engine: Engine) -> None:
    _sync(com_moipora)
    republicado = copy.deepcopy(RREO)
    alvo = next(
        i
        for i in republicado["items"]
        if i["cod_conta"] == CONTA and i["coluna"] == "PREVISÃO INICIAL"
    )
    alvo["valor"] = int(alvo["valor"]) + 1000
    segunda = _sync(com_moipora, republicado)
    assert segunda.alterados == 1 and segunda.novos == 0
    with admin_engine.connect() as c:
        v = c.execute(
            text(
                "SELECT value FROM public_data.fiscal_observations WHERE "
                "account_code = :c AND column_name = 'PREVISÃO INICIAL'"
            ),
            {"c": CONTA},
        ).scalar()
        versoes = c.execute(
            text(
                "SELECT count(*) FROM public_data.source_records "
                "WHERE dataset = 'rreo' AND external_key LIKE :k"
            ),
            {"k": f"%|PREVISÃO INICIAL|{CONTA}|%"},
        ).scalar()
    assert v == Decimal(alvo["valor"]) and versoes >= 2


def test_denominador_ausente(com_moipora: Engine, cenario: Cenario) -> None:
    sem_pop = copy.deepcopy(RREO)
    for i in sem_pop["items"]:
        i["populacao"] = None
    _sync(com_moipora, sem_pop)
    client = cenario.client()
    entrar(client, cenario.leitor_a.email)
    serie = client.get(
        "/api/v1/fiscal/serie",
        params={
            "municipio_ibge": "5213400",
            "anexo": "RREO-Anexo 01",
            "conta": CONTA,
            "coluna": "PREVISÃO INICIAL",
        },
    ).json()
    assert serie[0]["per_capita"] is None
    assert serie[0]["motivo_sem_per_capita"] == "população do exercício não informada"


def test_linha_de_outro_ente_e_rejeitada(com_moipora: Engine) -> None:
    errado = copy.deepcopy(RREO)
    errado["items"][0]["cod_ibge"] = 5208707
    with pytest.raises(RespostaInvalida):
        _sync(com_moipora, errado)


def test_nenhuma_linha_da_fonte_e_perdida(com_moipora: Engine, admin_engine: Engine) -> None:
    """No RREO real, o mesmo cod_conta se repete com descrições (conta) diferentes."""
    duplicada = copy.deepcopy(RREO)
    base = duplicada["items"][0]
    duplicada["items"] += [
        {**base, "conta": "Saúde", "valor": 111},
        {**base, "conta": "Educação", "valor": 222},
    ]
    contagem = _sync(com_moipora, duplicada)
    with admin_engine.connect() as c:
        n = c.execute(text("SELECT count(*) FROM public_data.fiscal_observations")).scalar()
    assert contagem.alterados == 0, "linhas distintas da fonte não podem colidir"
    assert n == len(duplicada["items"])
