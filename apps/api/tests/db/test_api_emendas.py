"""Radar de emendas pela API (PostgreSQL 17 real; dados do caso piloto com proveniência
'resposta fornecida pelo usuário' — não validam a API real da CGU)."""

from collections.abc import Iterator

import httpx2
import pytest
from sqlalchemy import Engine, text

from tests.db.cenarios import Cenario, entrar
from tests.db.conftest import limpar_dados_publicos
from tests.db.test_cgu_ingestao import _client, _servidor
from virtusgov.ingestion import cgu

CNPJ_FMS = "11804208000180"
DOC = "257001000012025OB070620"


@pytest.fixture
def com_piloto(cenario: Cenario, ingestion_engine: Engine) -> Iterator[Cenario]:
    limpar_dados_publicos(cenario.admin_engine)
    with cenario.admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE public_data.sources SET status = 'ativo', contract_doc = "
                "'docs/integrations/cgu.md', contract_verified_at = now() WHERE code = :c"
            ),
            {"c": cgu.SOURCE_CODE},
        )
    cgu.sincronizar_emendas(ingestion_engine, _client(_servidor([])), ano=2025)
    with cenario.admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE public_data.sources SET status = 'nao_verificado', "
                "contract_doc = NULL, contract_verified_at = NULL WHERE code = :c"
            ),
            {"c": cgu.SOURCE_CODE},
        )
    yield cenario


def test_pagamento_do_piloto_aparece_como_pagamento_nunca_saldo(com_piloto: Cenario) -> None:
    client = com_piloto.client()
    entrar(client, com_piloto.leitor_a.email)
    pagina = client.get("/api/v1/emendas", params={"cnpj": CNPJ_FMS}).json()
    [emenda] = pagina["items"]
    assert emenda["codigo"] == "71100002" and emenda["ano"] == 2025
    assert emenda["autor"] == "Bancada de Goiás"
    favorecido = emenda["valores_do_favorecido"]
    assert favorecido["pagamento"] == "227282.00", "dinheiro serializado como string decimal"
    assert favorecido["empenho"] is None and favorecido["liquidacao"] is None
    assert emenda["valores_cgu"]["pago"] is None, "total nacional não informado ≠ zero"

    detalhe = client.get(f"/api/v1/emendas/{emenda['id']}").json()
    [doc] = detalhe["documentos"]
    assert doc["codigo"] == DOC and doc["fase"] == "pagamento" and doc["valor"] == "227282.00"
    assert doc["data"] == "2025-12-04" and doc["acao"] == "2E89"
    assert doc["link_oficial"] == f"https://portaldatransparencia.gov.br/despesas/pagamento/{DOC}"
    assert detalhe["valores_por_fase"]["pagamento"] == "227282.00"
    assert detalhe["saldo"]["saldo_municipal"] is None
    assert detalhe["saldo"]["credito_bancario_conciliado"] is None
    assert "não são inferidos" in detalhe["saldo"]["observacao"]
    assert detalhe["proveniencia"]["fonte"] == "CGU — API do Portal da Transparência"


def test_filtros_e_documento(com_piloto: Cenario) -> None:
    client = com_piloto.client()
    entrar(client, com_piloto.admin_b.email)
    assert client.get("/api/v1/emendas", params={"ano": 2024}).json()["items"] == []
    assert len(client.get("/api/v1/emendas", params={"acao": "2E89"}).json()["items"]) == 1
    assert client.get("/api/v1/emendas", params={"cnpj": "00000000000000"}).json()["items"] == []
    assert client.get("/api/v1/emendas", params={"cnpj": "123"}).status_code == 422
    doc = client.get(f"/api/v1/documentos-financeiros/{DOC.lower()}")
    assert doc.status_code == 200 and doc.json()["valor"] == "227282.00"
    assert client.get("/api/v1/documentos-financeiros/2570010000120250B0000000").status_code == 404


def test_radar_exige_sessao_e_cgu_inativa_nao_sincroniza(com_piloto: Cenario) -> None:
    assert com_piloto.client().get("/api/v1/emendas").status_code == 401
    admin = com_piloto.client()
    entrar(admin, com_piloto.plataforma.email)
    resp = admin.post("/api/v1/integracoes/cgu.api/sincronizar", json={"ano": 2025})
    assert resp.status_code == 409 and resp.json()["codigo"] == "fonte_inativa"


def test_documento_com_valor_ambiguo_falha_sem_gravar(
    cgu_ativa_api: None, ingestion_engine: Engine, admin_engine: Engine
) -> None:
    def handler(req: httpx2.Request) -> httpx2.Response:
        base = _servidor([])
        if "/despesas/documentos/" in req.url.path:
            return httpx2.Response(
                200, json={"documento": DOC, "fase": "Pagamento", "valor": "227.282"}
            )
        return base(req)

    with pytest.raises(Exception, match="ambíguo"):
        cgu.sincronizar_emendas(ingestion_engine, _client(handler), ano=2025)
    with admin_engine.connect() as c:
        n = c.execute(text("SELECT count(*) FROM public_data.financial_documents")).scalar()
    assert n == 0


@pytest.fixture
def cgu_ativa_api(admin_engine: Engine) -> Iterator[None]:
    limpar_dados_publicos(admin_engine)
    with admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE public_data.sources SET status = 'ativo', contract_doc = "
                "'docs/integrations/cgu.md', contract_verified_at = now() WHERE code = :c"
            ),
            {"c": cgu.SOURCE_CODE},
        )
    yield
    with admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE public_data.sources SET status = 'nao_verificado', "
                "contract_doc = NULL, contract_verified_at = NULL WHERE code = :c"
            ),
            {"c": cgu.SOURCE_CODE},
        )
