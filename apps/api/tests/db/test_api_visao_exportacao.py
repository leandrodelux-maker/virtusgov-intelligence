"""Visão geral e exportação CSV (PostgreSQL 17 real; piloto com fixture rotulada)."""

import uuid

from sqlalchemy import text

from tests.db.cenarios import Cenario, entrar
from tests.db.test_api_emendas import CNPJ_FMS, com_piloto  # noqa: F401 — fixture


def test_visao_geral_com_cnpj_da_organizacao(com_piloto: Cenario) -> None:  # noqa: F811
    with com_piloto.admin_engine.begin() as c:
        c.execute(
            text("UPDATE core.organizations SET cnpj = :c WHERE id = :o"),
            {"c": CNPJ_FMS, "o": com_piloto.org_a},
        )
        # Segundo vínculo do MESMO documento a outra emenda: o valor não pode duplicar.
        outra = uuid.uuid7()
        c.execute(
            text(
                "INSERT INTO public_data.amendments (id, year, code) VALUES (:i, 2025, 'TESTE-DUP')"
            ),
            {"i": outra},
        )
        c.execute(
            text(
                "INSERT INTO public_data.amendment_documents (amendment_id, document_code, "
                "phase) VALUES (:i, '257001000012025OB070620', 'pagamento')"
            ),
            {"i": outra},
        )
    client = com_piloto.client()
    entrar(client, com_piloto.admin_a.email)
    v = client.get("/api/v1/visao-geral").json()
    assert v["organizacao"]["cnpj"] == CNPJ_FMS
    org = v["emendas_da_organizacao"]
    assert org["disponivel"] is True
    assert org["pago"] == "227282.00", "documento ligado a 2 emendas conta uma vez"
    assert org["emendas"] == 2 and org["documentos"] == 1
    assert org["empenhado"] is None and org["liquidado"] is None
    assert v["fontes"]["total"] == 12


def test_visao_geral_sem_cnpj_e_honesta(com_piloto: Cenario) -> None:  # noqa: F811
    client = com_piloto.client()
    entrar(client, com_piloto.admin_b.email)
    org = client.get("/api/v1/visao-geral").json()["emendas_da_organizacao"]
    assert org["disponivel"] is False and "CNPJ" in org["motivo"]
    assert org["pago"] is None


def test_exportacao_csv_protegida_e_em_pt_br(com_piloto: Cenario) -> None:  # noqa: F811
    with com_piloto.admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE public_data.amendments SET author_name = '=HYPERLINK(\"x\")' "
                "WHERE code = '71100002'"
            )
        )
    client = com_piloto.client()
    entrar(client, com_piloto.leitor_a.email)
    resp = client.get("/api/v1/emendas/exportar", params={"cnpj": CNPJ_FMS})
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/csv")
    assert "attachment" in resp.headers["content-disposition"]
    texto = resp.content.decode("utf-8-sig")
    linhas = texto.splitlines()
    assert linhas[0].startswith("Ano;Código da emenda;")
    assert "'=HYPERLINK" in linhas[1], "fórmula neutralizada"
    assert "227282,00" in linhas[1]
    assert client.get("/api/v1/emendas/exportar", params={"cnpj": "x"}).status_code == 422
