"""Transferegov (transferências especiais) com API PostgREST SIMULADA e valores SINTÉTICOS.

Os NOMES de recursos e colunas são os do OpenAPI real verificado em 24/11/2026; os valores são
fictícios. A carga real (GO) está em docs/evidencias (etapa 16).
"""

import json
from collections.abc import Iterator
from decimal import Decimal
from typing import Any

import httpx2
import pytest
from sqlalchemy import Engine, text

from tests.db.cenarios import Cenario, entrar
from tests.db.conftest import limpar_dados_publicos
from virtusgov.ids import new_id
from virtusgov.ingestion import core, transferegov

BANCARIOS = ("banco", "agencia", "conta")


def _plano(i: int, ano: int) -> dict[str, Any]:
    return {
        "id_plano_acao": i,
        "codigo_plano_acao": f"09032025-{i:06d}",
        "ano_plano_acao": ano,
        "codigo_emenda_parlamentar_formatado_plano_acao": f"20253900{i:04d}-PARLAMENTAR SINTETICO",
        "nome_parlamentar_emenda_plano_acao": "Parlamentar Sintético",
        "cnpj_beneficiario_plano_acao": "02321909000177",
        "nome_beneficiario_plano_acao": "MUNICIPIO SINTETICO",
        "uf_beneficiario_plano_acao": "GO",
        "situacao_plano_acao": "CIENTE",
        "modalidade_plano_acao": "Especial",
        "descricao_programacao_orcamentaria_plano_acao": "Programação sintética",
        "motivo_impedimento_plano_acao": None,
        "valor_custeio_plano_acao": Decimal("198000.0"),
        "valor_investimento_plano_acao": Decimal("0.0"),
    }


def _cliente(planos: list[dict[str, Any]], log: list[str]) -> Any:
    def handler(req: httpx2.Request) -> httpx2.Response:
        log.append(str(req.url))
        select = req.url.params.get("select", "")
        assert not any(b in select for b in BANCARIOS), "dado bancário nunca é pedido"
        recurso = req.url.path.rsplit("/", 1)[-1]
        if recurso == "plano_acao_especial":
            assert req.url.params["uf_beneficiario_plano_acao"] == "eq.GO"
            ini, lim = int(req.url.params["offset"]), int(req.url.params["limit"])
            corpo: Any = planos[ini : ini + lim]
        elif recurso == "plano_trabalho_especial":
            ids = req.url.params["id_plano_acao"].removeprefix("in.(").removesuffix(")")
            corpo = [
                {
                    "id_plano_trabalho": 900 + int(x),
                    "id_plano_acao": int(x),
                    "situacao_plano_trabalho": "Em execução",
                    "data_inicio_execucao_plano_trabalho": "2025-03-01",
                    "data_fim_execucao_plano_trabalho": "2026-03-01",
                    "prazo_execucao_meses_plano_trabalho": 12,
                    "classificacao_orcamentaria_pt": "Custeio",
                }
                for x in ids.split(",")
            ]
        elif recurso == "executor_especial":
            ids = req.url.params["id_plano_acao"].removeprefix("in.(").removesuffix(")")
            corpo = [
                {
                    "id_executor": 500 + int(x),
                    "id_plano_acao": int(x),
                    "cnpj_executor": "02.321.909/0001-77",
                    "nome_executor": "MUNICIPIO SINTETICO",
                    "objeto_executor": "Aquisição de insumos (SINTÉTICO)",
                    "vl_custeio_executor": Decimal("198000.0"),
                    "vl_investimento_executor": Decimal("0"),
                }
                for x in ids.split(",")
            ]
        elif recurso == "meta_especial":
            ids = req.url.params["id_executor"].removeprefix("in.(").removesuffix(")")
            corpo = [
                {
                    "id_meta": 700 + int(x),
                    "id_executor": int(x),
                    "sequencial_meta": 1,
                    "nome_meta": "Meta sintética",
                    "desc_meta": "Descrição sintética",
                    "un_medida_meta": "unidade",
                    "qt_uniade_meta": Decimal("10"),
                    "qt_meses_meta": 6,
                    "vl_custeio_emenda_especial_meta": Decimal("198000"),
                    "vl_investimento_emenda_especial_meta": Decimal("0"),
                    "vl_custeio_recursos_proprios_meta": None,
                    "vl_investimento_recursos_proprios_meta": None,
                }
                for x in ids.split(",")
            ]
        else:
            return httpx2.Response(404)
        return httpx2.Response(200, content=json.dumps(corpo, default=str).encode())

    fonte = core.Fonte(
        id=None,  # type: ignore[arg-type]
        code=transferegov.SOURCE_CODE,
        base_url="https://api.transferegov.gestao.gov.br",
        status="ativo",
        min_interval_ms=100,
    )
    return transferegov.build_client(
        fonte, transport=httpx2.MockTransport(handler), sleep=lambda _: None, max_retries=0
    )


@pytest.fixture
def com_go(ingestion_engine: Engine, admin_engine: Engine) -> Iterator[Engine]:
    limpar_dados_publicos(admin_engine)
    with admin_engine.begin() as c:
        c.execute(text("DELETE FROM public_data.special_transfer_plans"))
        c.execute(
            text(
                "INSERT INTO public_data.states (code, acronym, name, region_code, "
                "region_acronym, region_name) VALUES ('52', 'GO', 'Goiás', '5', 'CO', "
                "'Centro-Oeste')"
            )
        )
    yield ingestion_engine
    with admin_engine.begin() as c:
        c.execute(text("DELETE FROM public_data.special_transfer_plans"))
    limpar_dados_publicos(admin_engine)


def test_paginacao_lotes_e_idempotencia(com_go: Engine, admin_engine: Engine) -> None:
    planos = [_plano(i, 2025) for i in range(1, 503)]  # > 1 página de 500
    log: list[str] = []
    contagem = transferegov.sincronizar(com_go, _cliente(planos, log), ufs=["52"])
    assert contagem.novos == 502
    assert sum("plano_acao_especial" in u for u in log) == 2, "duas páginas"
    with admin_engine.connect() as c:
        p = c.execute(
            text("SELECT * FROM public_data.special_transfer_plans WHERE plan_id = 7")
        ).one()
    assert p.amendment_code == "202539000007" and str(p.costing_amount) == "198000.00"
    assert (
        p.beneficiary_cnpj == "02321909000177"
        and p.work_plan["prazo_execucao_meses_plano_trabalho"] == 12
    )
    assert p.executors[0]["cnpj_executor"] == "02321909000177"
    assert p.executors[0]["metas"][0]["nome_meta"] == "Meta sintética"
    assert "conta" not in json.dumps(p.executors), "nada bancário guardado"
    de_novo = transferegov.sincronizar(com_go, _cliente(planos, []), ufs=["GO"])
    assert de_novo.inalterados == 502 and de_novo.novos == 0


def test_api_lista_detalhe_e_vinculo_com_emenda(
    com_go: Engine, admin_engine: Engine, cenario: Cenario
) -> None:
    transferegov.sincronizar(com_go, _cliente([_plano(7, 2025)], []), ufs=["GO"])
    with admin_engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO public_data.amendments (id, year, code, number) "
                "VALUES (:i, 2025, '202539000007', '0007')"
            ),
            {"i": new_id()},
        )
    client = cenario.client()
    entrar(client, cenario.leitor_a.email)
    lista = client.get("/api/v1/transferencias-especiais", params={"cnpj": "02321909000177"}).json()
    assert [p["plano_id"] for p in lista["items"]] == [7]
    assert (
        client.get("/api/v1/transferencias-especiais", params={"codigo_emenda": "39000007"}).json()[
            "items"
        ][0]["codigo_emenda"]
        == "202539000007"
    )
    detalhe = client.get("/api/v1/transferencias-especiais/7").json()
    assert detalhe["executores"][0]["objeto"] == "Aquisição de insumos (SINTÉTICO)"
    assert detalhe["executores"][0]["metas"][0]["custeio_emenda"] == "198000"
    assert detalhe["proveniencia"]["fonte"] == "Transferegov — Transferências especiais"
    emenda = client.get("/api/v1/emendas", params={"codigo": "202539000007"}).json()["items"][0]
    vinculo = client.get(f"/api/v1/emendas/{emenda['id']}").json()["planos_acao_transferegov"]
    assert [p["plano_id"] for p in vinculo] == [7]
    assert client.get("/api/v1/transferencias-especiais/999").status_code == 404
