"""PNCP + banco de preços com dados SINTÉTICOS (valores fictícios só para teste), transporte
simulado e PostgreSQL 17 real. A validação real do PNCP está em tests/externo."""

import json
from collections.abc import Iterator
from datetime import date
from decimal import Decimal
from typing import Any

import httpx2
import pytest
from sqlalchemy import Engine, text

from tests.db.cenarios import Cenario, entrar
from tests.db.conftest import limpar_dados_publicos
from virtusgov.ingestion import core, pncp

ORGAO = {"cnpj": "01409580000138", "razaoSocial": "ÓRGÃO SINTÉTICO DE TESTE"}
UNIDADE = {"codigoIbge": "5213400", "ufSigla": "GO", "codigoUnidade": "1", "nomeUnidade": "Teste"}


def _contratacao(seq: int) -> dict[str, Any]:
    return {
        "numeroControlePNCP": f"01409580000138-1-{seq:06d}/2025",
        "anoCompra": 2025,
        "sequencialCompra": seq,
        "orgaoEntidade": ORGAO,
        "unidadeOrgao": UNIDADE,
        "modalidadeId": 6,
        "objetoCompra": "Aquisição sintética de luvas",
        "valorTotalEstimado": 1000.5,
        "dataPublicacaoPncp": "2025-11-03T11:04:42",
    }


ITENS = {
    1: [
        {
            "numeroItem": 1,
            "descricao": "LUVA DE PROCEDIMENTO LÁTEX",
            "unidadeMedida": "UN",
            "quantidade": 100,
            "valorUnitarioEstimado": 0.35,
            "valorTotal": 35,
        },
        {
            "numeroItem": 2,
            "descricao": "Luva de procedimento látex",
            "unidadeMedida": "CX",
            "quantidade": 10,
            "valorUnitarioEstimado": 32.9,
            "valorTotal": 329,
        },
        {
            "numeroItem": 3,
            "descricao": "Luva de procedimento sigilosa",
            "unidadeMedida": "UN",
            "quantidade": 5,
            "valorUnitarioEstimado": 99.0,
            "orcamentoSigiloso": True,
        },
    ],
    2: [
        {
            "numeroItem": 1,
            "descricao": "Luva procedimento latex tam M",
            "unidadeMedida": "Unidade",
            "quantidade": 50,
            "valorUnitarioEstimado": v,
            "valorTotal": 1,
        }
        for v in []
    ],
}
# Contratação 2: quatro itens "unidade" com um outlier claro (valores sintéticos).
ITENS[2] = [
    {
        "numeroItem": n,
        "descricao": "Luva procedimento latex tam M",
        "unidadeMedida": "Unidade",
        "quantidade": 50,
        "valorUnitarioEstimado": v,
    }
    for n, v in enumerate([0.30, 0.32, 0.34, 9.90], start=1)
]


def _handler(log: list[str]) -> Any:
    def handler(req: httpx2.Request) -> httpx2.Response:
        log.append(req.url.path)
        if req.url.path.endswith("/pncp/v1/modalidades"):
            return httpx2.Response(
                200,
                json=[
                    {"id": 6, "nome": "Pregão - Eletrônico", "statusAtivo": True},
                    {"id": 8, "nome": "Dispensa", "statusAtivo": True},
                ],
            )
        if req.url.path.endswith("/contratacoes/publicacao"):
            assert req.url.params["dataInicial"] == "20251101"
            assert req.url.params["codigoMunicipioIbge"] == "5213400"
            if req.url.params["codigoModalidadeContratacao"] == "8":
                return httpx2.Response(204)
            return httpx2.Response(
                200,
                content=json.dumps(
                    {
                        "data": [_contratacao(1), _contratacao(2)],
                        "totalRegistros": 2,
                        "totalPaginas": 1,
                        "numeroPagina": 1,
                        "paginasRestantes": 0,
                        "empty": False,
                    }
                ).encode(),
            )
        if req.url.path.endswith("/itens"):
            seq = int(req.url.path.split("/")[-2])
            return httpx2.Response(200, content=json.dumps(ITENS[seq]).encode())
        return httpx2.Response(404)

    return handler


@pytest.fixture
def pncp_dados(ingestion_engine: Engine, admin_engine: Engine) -> Iterator[list[str]]:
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
    log: list[str] = []
    with ingestion_engine.connect() as c:
        fonte = core.get_fonte(c, pncp.SOURCE_CODE)
    client = pncp.build_client(
        fonte, transport=httpx2.MockTransport(_handler(log)), sleep=lambda _: None
    )
    pncp.sincronizar(
        ingestion_engine,
        client,
        municipio_ibge="5213400",
        data_inicial=date(2025, 11, 1),
        data_final=date(2025, 11, 30),
    )
    yield log


def test_ingestao_204_sigilo_e_unidades(pncp_dados: list[str], admin_engine: Engine) -> None:
    with admin_engine.connect() as c:
        itens = {
            (r.control_number[-11:], r.item_number): r
            for r in c.execute(text("SELECT * FROM public_data.procurement_items"))
        }
        mods = c.execute(text("SELECT count(*) FROM public_data.procurement_modalities")).scalar()
        notice = c.execute(
            text("SELECT estimated_total FROM public_data.procurement_notices LIMIT 1")
        ).scalar()
    assert mods == 2
    assert notice == Decimal("1000.50")
    assert itens[("000001/2025", 1)].unit_normalized == "unidade"
    assert itens[("000001/2025", 2)].unit_normalized == "caixa"
    assert itens[("000001/2025", 1)].unit_price == Decimal("0.3500")
    sig = itens[("000001/2025", 3)]
    assert sig.confidential is True and sig.unit_price is None, "sigiloso sem valor"
    assert sum(p.endswith("/contratacoes/publicacao") for p in pncp_dados) == 2


def test_pesquisa_de_precos_agrupa_unidades_e_exclui_outlier(
    pncp_dados: list[str], cenario: Cenario
) -> None:
    client = cenario.client()
    entrar(client, cenario.leitor_a.email)
    r = client.get("/api/v1/precos/pesquisa", params={"termo": "luva procedimento"}).json()
    grupos = {g["unidade"]: g for g in r["grupos"]}
    assert set(grupos) == {"unidade", "caixa"}, "unidades incompatíveis não se misturam"
    un = grupos["unidade"]
    assert un["total"] == 5 and un["mantidos"] == 4
    excluido = [a for a in un["amostra"] if a["outlier"]]
    assert [a["valor_unitario"] for a in excluido] == ["9.9000"]
    assert un["estatisticas"]["maximo"] == "0.3500"
    assert all(a["descricao"] != "Luva de procedimento sigilosa" for a in un["amostra"])
    cx = grupos["caixa"]
    assert cx["suficiente"] is False and any("insuficiente" in a for a in cx["alertas"])
    assert any("não substitui" in x for x in r["ressalvas"])


def test_exportacao_reproduzivel(pncp_dados: list[str], cenario: Cenario) -> None:
    client = cenario.client()
    entrar(client, cenario.leitor_a.email)
    params = {"termo": "luva", "unidade": "UN"}
    a = client.get("/api/v1/precos/pesquisa.csv", params=params)
    b = client.get("/api/v1/precos/pesquisa.csv", params=params)
    assert a.status_code == 200 and a.content == b.content, "mesma consulta → mesmo arquivo"
    texto = a.content.decode("utf-8-sig")
    assert "Metodologia" in texto and "0,3000" in texto and "caixa" not in texto.lower()
    assert client.get("/api/v1/precos/pesquisa", params={"termo": "lu"}).status_code == 422
    lista = client.get("/api/v1/contratacoes", params={"municipio_ibge": "5213400"}).json()
    assert len(lista) == 2 and lista[0]["itens"] in (3, 4)
