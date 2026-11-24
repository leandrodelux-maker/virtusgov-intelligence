"""Sanções com dados SINTÉTICOS (fictícios, só para teste), transporte simulado e PG real."""

import json
from collections.abc import Iterator
from datetime import date, timedelta
from typing import Any

import httpx2
import pytest
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError

from tests.db.cenarios import Cenario, entrar
from tests.db.conftest import limpar_dados_publicos
from tests.db.test_cgu_ingestao import CHAVE_FICTICIA
from virtusgov.ingestion import cgu, cgu_sancoes, core
from virtusgov.ingestion.http import FonteIndisponivel

CNPJ = "11804208000180"
HOMONIMO = "11222333000181"
FUTURO = (date.today() + timedelta(days=200)).strftime("%d/%m/%Y")


def _sancao(i: int, doc: str, fim: str, **extra: Any) -> dict[str, Any]:
    return {
        "id": i,
        "dataInicioSancao": "01/02/2024",
        "dataFimSancao": fim,
        "tipoSancao": {"descricaoResumida": "Impedimento (sintético)"},
        "orgaoSancionador": {"nome": "Órgão sintético", "siglaUf": "GO"},
        "sancionado": {"nome": "MESMO NOME LTDA", "codigoFormatado": doc},
        "pessoa": {"cnpjFormatado": doc, "nome": "MESMO NOME LTDA"},
        **extra,
    }


def _cliente(status: int = 200, cnpj: str = CNPJ, formatado: str = CNPJ) -> Any:
    def handler(req: httpx2.Request) -> httpx2.Response:
        if status != 200:
            return httpx2.Response(status)
        if int(req.url.params["pagina"]) > 1:
            return httpx2.Response(200, json=[])
        corpo: list[dict[str, Any]] = []
        if req.url.path.endswith("/ceis"):
            assert req.url.params["codigoSancionado"] == cnpj
            corpo = [
                _sancao(1, formatado, FUTURO),
                _sancao(2, formatado, "31/12/2024"),
                _sancao(3, HOMONIMO, FUTURO),
            ]  # homônimo com outro CNPJ
        elif req.url.path.endswith("/cnep"):
            corpo = [_sancao(4, formatado, FUTURO, valorMulta=12500.5)]
        return httpx2.Response(200, content=json.dumps(corpo).encode())

    fonte = core.Fonte(
        id=None,
        code=cgu.SOURCE_CODE,  # type: ignore[arg-type]
        base_url="https://api.portaldatransparencia.gov.br/api-de-dados",
        status="ativo",
        min_interval_ms=100,
    )
    return cgu.build_client(
        fonte,
        CHAVE_FICTICIA,
        transport=httpx2.MockTransport(handler),
        sleep=lambda _: None,
        max_retries=0,
    )


@pytest.fixture
def cgu_ativa_sancoes(ingestion_engine: Engine, admin_engine: Engine) -> Iterator[Engine]:
    limpar_dados_publicos(admin_engine)
    with admin_engine.begin() as c:
        c.execute(text("DELETE FROM public_data.sanctions"))
        c.execute(
            text(
                "UPDATE public_data.sources SET status = 'ativo', contract_doc = "
                "'docs/integrations/cgu.md', contract_verified_at = now() WHERE code = :c"
            ),
            {"c": cgu.SOURCE_CODE},
        )
    yield ingestion_engine
    with admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE public_data.sources SET status = 'nao_verificado', "
                "contract_doc = NULL, contract_verified_at = NULL WHERE code = :c"
            ),
            {"c": cgu.SOURCE_CODE},
        )


def test_consulta_por_cnpj_ignora_homonimo_e_classifica_vigencia(
    cgu_ativa_sancoes: Engine, cenario: Cenario
) -> None:
    cgu_sancoes.consultar(cgu_ativa_sancoes, _cliente(), cnpj="11.804.208/0001-80")
    client = cenario.client()
    entrar(client, cenario.leitor_a.email)
    c = client.get(f"/api/v1/fornecedores/{CNPJ}/sancoes").json()
    assert {(s["cadastro"], s["situacao"]) for s in c["sancoes"]} == {
        ("CEIS", "vigente"),
        ("CEIS", "encerrada"),
        ("CNEP", "vigente"),
    }
    assert all(HOMONIMO not in json.dumps(s) for s in c["sancoes"])
    assert c["consulta"]["status"] == "sucesso"
    assert any(
        "não equivale a certidão negativa" in r.lower() or "NÃO equivale" in r
        for r in c["ressalvas"]
    )
    multa = next(s for s in c["sancoes"] if s["cadastro"] == "CNEP")["valor_multa"]
    assert multa == "12500.50"
    homonimo = client.get(f"/api/v1/fornecedores/{HOMONIMO}/sancoes").json()
    assert homonimo["sancoes"] == [] and homonimo["consulta"] is None
    assert "Nenhuma consulta realizada" in homonimo["resultado"]


def test_api_indisponivel_registra_falha_e_comprovante_honesto(
    cgu_ativa_sancoes: Engine, cenario: Cenario
) -> None:
    with pytest.raises(FonteIndisponivel):
        cgu_sancoes.consultar(cgu_ativa_sancoes, _cliente(status=503), cnpj=CNPJ)
    client = cenario.client()
    entrar(client, cenario.leitor_a.email)
    c = client.get(f"/api/v1/fornecedores/{CNPJ}/sancoes").json()
    assert c["consulta"]["status"] == "falha"
    assert "não foi concluída" in c["resultado"]


def test_cnpj_invalido_e_fonte_inativa(cenario: Cenario) -> None:
    client = cenario.client()
    entrar(client, cenario.admin_a.email)
    r = client.get("/api/v1/fornecedores/11804208000181/sancoes")
    assert r.status_code == 422 and r.json()["codigo"] == "cnpj_invalido"
    inativa = client.post(f"/api/v1/fornecedores/{CNPJ}/sancoes/consultar")
    assert inativa.status_code == 409 and inativa.json()["codigo"] == "fonte_inativa"
    csv = client.get(f"/api/v1/fornecedores/{CNPJ}/sancoes.csv")
    assert csv.status_code == 200 and "Ressalva" in csv.content.decode("utf-8-sig")


def test_cnpj_alfanumerico_de_ponta_a_ponta(
    cgu_ativa_sancoes: Engine, cenario: Cenario, admin_engine: Engine
) -> None:
    """IN RFB 2.229/2024: CNPJ alfanumérico (exemplo oficial 12.ABC.345/01DE-35, SINTÉTICO aqui)
    passa pela ingestão (fonte formatada), pela restrição do banco e pela rota (minúsculas
    normalizadas)."""
    alfa = "12ABC34501DE35"
    cgu_sancoes.consultar(
        cgu_ativa_sancoes,
        _cliente(cnpj=alfa, formatado="12.ABC.345/01DE-35"),
        cnpj="12abc34501de35",
    )
    client = cenario.client()
    entrar(client, cenario.leitor_a.email)
    c = client.get("/api/v1/fornecedores/12abc34501de35/sancoes").json()
    assert c["cnpj"] == alfa
    assert len(c["sancoes"]) == 3 and all(HOMONIMO not in json.dumps(s) for s in c["sancoes"])
    assert client.get("/api/v1/fornecedores/12ABC34501DE36/sancoes").status_code == 422
    with admin_engine.begin() as conn:
        conn.execute(
            text("UPDATE core.organizations SET cnpj = :c WHERE id = :o"),
            {"c": alfa, "o": cenario.org_a},
        )
    with pytest.raises(IntegrityError), admin_engine.begin() as conn:
        conn.execute(
            text("UPDATE core.organizations SET cnpj = '12abc34501de35' WHERE id = :o"),
            {"o": cenario.org_a},
        )
    # O downgrade da 0016 recusa (corretamente) CNPJ alfanumérico gravado: não deixar resíduo.
    with admin_engine.begin() as conn:
        conn.execute(
            text("UPDATE core.organizations SET cnpj = NULL WHERE id = :o"), {"o": cenario.org_a}
        )
        conn.execute(
            text("DELETE FROM public_data.sanctions WHERE subject_document = :c"), {"c": alfa}
        )
