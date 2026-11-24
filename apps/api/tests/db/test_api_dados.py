"""API de territórios e Central de Integrações (PostgreSQL 17 real; dados IBGE de fixture real)."""

import json
from pathlib import Path

import httpx2
import pytest
from sqlalchemy import Engine, text

from tests.db.cenarios import Cenario, entrar
from virtusgov.ingestion import ibge
from virtusgov.ingestion.http import SourceClient

FIX = Path(__file__).resolve().parents[1] / "fixtures" / "ibge"


@pytest.fixture
def com_municipios(cenario: Cenario, ingestion_engine: Engine) -> Cenario:
    estados = json.loads((FIX / "estados.json").read_text(encoding="utf-8"))
    go = json.loads((FIX / "estados-52-municipios-nivelado.json").read_text(encoding="utf-8"))
    with cenario.admin_engine.begin() as c:
        c.execute(
            text("UPDATE public_data.sources SET status = 'ativo' WHERE code = :c"),
            {"c": ibge.SOURCE_CODE},
        )
        c.execute(
            text(
                "UPDATE ingestion.jobs SET status = 'cancelled' "
                "WHERE status IN ('queued', 'running')"
            )
        )

    def handler(req: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(200, json=estados if req.url.path.endswith("/estados") else go)

    client = SourceClient(
        base_url="https://servicodados.ibge.gov.br/api/v1/localidades",
        allowed_hosts=ibge.ALLOWED_HOSTS,
        min_interval_seconds=0,
        transport=httpx2.MockTransport(handler),
    )
    ibge.sincronizar(ingestion_engine, client, ufs=["52"])
    return cenario


def test_busca_de_municipio_com_proveniencia(com_municipios: Cenario) -> None:
    client = com_municipios.client()
    entrar(client, com_municipios.leitor_a.email)
    resp = client.get("/api/v1/municipios", params={"uf": "go", "busca": "moip"})
    assert resp.status_code == 200
    [moipora] = resp.json()
    assert moipora["codigo_ibge"] == "5213400" and moipora["nome"] == "Moiporá"
    assert moipora["uf"] == "GO"
    assert moipora["proveniencia"]["fonte"] == "IBGE — Localidades"
    assert moipora["proveniencia"]["coletado_em"] is not None
    assert client.get("/api/v1/municipios/5213400").json()["nome"] == "Moiporá"
    assert client.get("/api/v1/municipios/0000000").status_code == 404
    assert client.get("/api/v1/municipios/abc").status_code == 422


def test_dados_exigem_sessao(com_municipios: Cenario) -> None:
    assert com_municipios.client().get("/api/v1/municipios").status_code == 401


def test_central_de_integracoes_mostra_status_real(com_municipios: Cenario) -> None:
    client = com_municipios.client()
    entrar(client, com_municipios.admin_a.email)
    fontes = {f["codigo"]: f for f in client.get("/api/v1/integracoes").json()}
    assert fontes["ibge.localidades"]["status"] == "ativo"
    assert fontes["ibge.localidades"]["sincronizacao_disponivel"] is True
    assert fontes["ibge.localidades"]["ultima_sincronizacao_sucesso"] is not None
    assert fontes["ibge.localidades"]["ultima_execucao"]["status"] == "sucesso"
    assert fontes["cgu.api"]["status"] == "nao_verificado"
    assert fontes["cgu.api"]["sincronizacao_disponivel"] is False
    execucoes = client.get("/api/v1/integracoes/ibge.localidades/execucoes").json()
    assert execucoes and execucoes[0]["novos"] + execucoes[0]["inalterados"] >= 273


def test_sincronizacao_manual_restrita_auditada_e_deduplicada(com_municipios: Cenario) -> None:
    comum = com_municipios.client()
    entrar(comum, com_municipios.admin_a.email)
    assert (
        comum.post("/api/v1/integracoes/ibge.localidades/sincronizar", json={}).status_code == 403
    )

    admin = com_municipios.client()
    entrar(admin, com_municipios.plataforma.email)
    primeira = admin.post("/api/v1/integracoes/ibge.localidades/sincronizar", json={"ufs": ["52"]})
    assert primeira.status_code == 202 and primeira.json()["enfileirado"] is True
    segunda = admin.post("/api/v1/integracoes/ibge.localidades/sincronizar", json={})
    assert segunda.json()["enfileirado"] is False, "dedupe de job ativo"
    inativa = admin.post("/api/v1/integracoes/cgu.api/sincronizar", json={})
    assert inativa.status_code == 409 and inativa.json()["codigo"] == "fonte_inativa"
    with com_municipios.admin_engine.connect() as c:
        eventos = c.execute(
            text(
                "SELECT count(*) FROM audit.events "
                "WHERE action = 'integracao.sincronizacao_solicitada' "
                "AND actor_user_id = :u"
            ),
            {"u": com_municipios.plataforma.id},
        ).scalar()
        payload = c.execute(
            text("SELECT payload FROM ingestion.jobs WHERE id = :j"),
            {"j": primeira.json()["job_id"]},
        ).scalar()
    assert eventos == 2
    assert payload["ufs"] == ["52"] and payload["solicitado_por"] == str(
        com_municipios.plataforma.id
    )
