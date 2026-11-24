"""Manutenção (P12, P16, P28) no PostgreSQL 17 real com dados SINTÉTICOS de teste.

O worker roda com o papel ingestion REAL (sem acesso direto ao schema workspace) e só usa as
funções SECURITY DEFINER do schema ingestion.
"""

import io
import json
import time
import zipfile
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import ProgrammingError

from tests.db.cenarios import Cenario
from tests.db.test_saas import _cliente, _slug, _upload
from virtusgov import manutencao
from virtusgov.ids import new_id
from virtusgov.storage import LocalStorage

DIA = 86400


def _documento(
    client: TestClient, dossie: str, titulo: str, conteudo: bytes, retencao: str | None = None
) -> str:
    corpo = {"tipo": "outro", "titulo": titulo}
    if retencao:
        corpo["retencao_ate"] = retencao
    doc: str = client.post(f"/api/v1/dossies/{dossie}/documentos", json=corpo).json()["id"]
    assert _upload(client, dossie, doc, f"{titulo}.txt", conteudo).status_code == 201
    return doc


def test_limpeza_de_sessoes_limites_redefinicoes_e_convites(
    cenario: Cenario, ingestion_engine: Engine, tmp_path: Path
) -> None:
    antigo = "now() - interval '40 days'"
    with cenario.admin_engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO core.rate_limits (bucket, key_hash, window_start, hits) "
                f"VALUES ('teste.limpeza', :k, {antigo}, 3), ('teste.recente', :k, now(), 1)"
            ),
            {"k": b"\x01" * 32},
        )
        c.execute(
            text(
                "INSERT INTO core.sessions (id, user_id, token_hash, idle_expires_at, "
                "absolute_expires_at, revoked_at) VALUES "
                f"(:a, :u, :h1, {antigo}, {antigo}, NULL), (:b, :u, :h2, now() + interval '1 hour',"
                " now() + interval '1 hour', NULL)"
            ),
            {
                "a": new_id(),
                "b": new_id(),
                "u": cenario.leitor_a.id,
                "h1": b"\x02" * 32,
                "h2": b"\x03" * 32,
            },
        )
        for aceito in (False, True):
            c.execute(
                text(
                    "INSERT INTO core.invitations (id, organization_id, email_normalized, role, "
                    "invited_by, token_hash, expires_at, accepted_at, accepted_by) VALUES "
                    f"(:i, :o, :e, 'leitor', :u, :h, {antigo}, "
                    f"{'now()' if aceito else 'NULL'}, {':u' if aceito else 'NULL'})"
                ),
                {
                    "i": new_id(),
                    "o": cenario.org_a,
                    "e": f"convite.{'aceito' if aceito else 'pendente'}@teste.gov.br",
                    "u": cenario.admin_a.id,
                    "h": (b"\x05" if aceito else b"\x04") * 32,
                },
            )
    res = manutencao.executar(ingestion_engine, LocalStorage(tmp_path))
    assert res.limpeza["limites"] >= 1 and res.limpeza["sessoes"] >= 1
    assert res.limpeza["convites"] >= 1
    with cenario.admin_engine.connect() as c:
        assert (
            c.execute(
                text("SELECT count(*) FROM core.rate_limits WHERE bucket = 'teste.recente'")
            ).scalar()
            == 1
        )
        assert (
            c.execute(
                text("SELECT count(*) FROM core.sessions WHERE user_id = :u"),
                {"u": cenario.leitor_a.id},
            ).scalar()
            == 1
        ), "sessão vigente não é apagada"
        assert (
            c.execute(
                text(
                    "SELECT count(*) FROM core.invitations WHERE email_normalized LIKE 'convite.%'"
                )
            ).scalar()
            == 1
        ), "convite aceito fica como trilha"


def test_expurgo_respeita_carencia_retencao_e_evidencia(
    cenario: Cenario, ingestion_engine: Engine, tmp_path: Path
) -> None:
    admin = _cliente(cenario, cenario.admin_a.email, tmp_path)
    dossie = admin.post("/api/v1/dossies", json={"titulo": "Dossiê de retenção"}).json()["id"]
    livre = _documento(admin, dossie, "livre", b"arquivo livre")
    retido = _documento(admin, dossie, "retido", b"arquivo retido", retencao="2031-12-31")
    recente = _documento(admin, dossie, "recente", b"excluido agora")
    evidencia = _documento(admin, dossie, "evidencia", b"evidencia do plano")
    plano = admin.put(
        f"/api/v1/dossies/{dossie}/plano",
        json={
            "objeto": "Custeio sintético",
            "status_aprovacao": "aprovado",
            "documento_evidencia_id": evidencia,
        },
    )
    usada = admin.post(
        f"/api/v1/dossies/{dossie}/documentos/{evidencia}/excluir", json={"motivo": "teste"}
    )
    assert plano.is_success, plano.text
    assert usada.status_code == 409 and usada.json()["codigo"] == "documento_em_uso"
    leitor = _cliente(cenario, cenario.leitor_a.email, tmp_path)
    assert (
        leitor.post(
            f"/api/v1/dossies/{dossie}/documentos/{livre}/excluir", json={"motivo": "leitor"}
        ).status_code
        == 403
    )
    for doc in (livre, retido, recente):
        r = admin.post(
            f"/api/v1/dossies/{dossie}/documentos/{doc}/excluir", json={"motivo": "Duplicado"}
        )
        assert r.status_code == 200, r.text
    assert date.fromisoformat(r.json()["expurgo_a_partir_de"]) > date.today()
    visiveis = {d["id"] for d in admin.get(f"/api/v1/dossies/{dossie}").json()["documentos"]}
    assert visiveis == {evidencia}, "excluídos somem do dossiê"
    with cenario.admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE workspace.documents SET deleted_at = now() - interval '40 days' "
                "WHERE id IN (:a, :b)"
            ),
            {"a": livre, "b": retido},
        )
        chaves = dict(
            c.execute(
                text(
                    "SELECT document_id::text, storage_key FROM workspace.document_versions "
                    "WHERE document_id IN (:a, :b, :c)"
                ),
                {"a": livre, "b": retido, "c": recente},
            ).all()
        )
    storage = LocalStorage(tmp_path)
    res = manutencao.executar(ingestion_engine, storage)
    assert res.arquivos_expurgados == 1 and res.falhas == 0
    assert not storage.path(cenario.org_a, chaves[livre]).exists()
    assert storage.path(cenario.org_a, chaves[retido]).exists(), "retenção até 2031"
    assert storage.path(cenario.org_a, chaves[recente]).exists(), "carência de 30 dias"
    with cenario.admin_engine.connect() as c:
        versao = c.execute(
            text(
                "SELECT purged_at, sha256 FROM workspace.document_versions WHERE document_id = :d"
            ),
            {"d": livre},
        ).one()
        assert versao.purged_at is not None and versao.sha256, "hash fica como trilha"
        assert (
            c.execute(
                text("SELECT count(*) FROM workspace.document_passages WHERE document_id = :d"),
                {"d": livre},
            ).scalar()
            == 0
        ), "texto indexado para a IA também é apagado"
    # Exportação não tenta ler arquivo expurgado.
    assert admin.get("/api/v1/organizacao/exportacao").status_code == 200


def test_exportacao_assincrona_e_expiracao(
    cenario: Cenario, ingestion_engine: Engine, tmp_path: Path
) -> None:
    admin = _cliente(cenario, cenario.admin_a.email, tmp_path)
    leitor = _cliente(cenario, cenario.leitor_a.email, tmp_path)
    outra = _cliente(cenario, cenario.admin_b.email, tmp_path)
    dossie = admin.post("/api/v1/dossies", json={"titulo": "Dossiê exportado"}).json()["id"]
    _documento(admin, dossie, "anexo", b"conteudo exportado")
    assert leitor.post("/api/v1/organizacao/exportacoes").status_code == 403
    pedido = admin.post("/api/v1/organizacao/exportacoes")
    assert pedido.status_code == 202, pedido.text
    eid = pedido.json()["id"]
    # O TestClient executa a tarefa em segundo plano antes de devolver a resposta.
    pronta = admin.get("/api/v1/organizacao/exportacoes").json()[0]
    assert pronta["id"] == eid and pronta["status"] == "pronta", pronta
    assert pronta["tamanho_bytes"] > 0 and len(pronta["sha256"]) == 64
    assert outra.get("/api/v1/organizacao/exportacoes").json() == [], "isolamento"
    assert outra.get(f"/api/v1/organizacao/exportacoes/{eid}/arquivo").status_code == 404
    baixada = admin.get(f"/api/v1/organizacao/exportacoes/{eid}/arquivo")
    assert baixada.status_code == 200 and baixada.headers["content-type"] == "application/zip"
    z = zipfile.ZipFile(io.BytesIO(baixada.content))
    assert json.loads(z.read("dados/dossies.json"))[0]["title"] == "Dossiê exportado"
    assert any(z.read(n) == b"conteudo exportado" for n in z.namelist() if "arquivos/" in n)
    with cenario.admin_engine.begin() as c:
        chave = c.execute(
            text(
                "UPDATE workspace.exports SET expires_at = now() - interval '1 minute' "
                "WHERE id = :i RETURNING storage_key"
            ),
            {"i": eid},
        ).scalar_one()
    storage = LocalStorage(tmp_path)
    assert storage.path(cenario.org_a, chave).exists()
    res = manutencao.executar(ingestion_engine, storage)
    assert res.exportacoes_expiradas == 1
    assert not storage.path(cenario.org_a, chave).exists()
    assert admin.get("/api/v1/organizacao/exportacoes").json()[0]["status"] == "expirada"
    assert admin.get(f"/api/v1/organizacao/exportacoes/{eid}/arquivo").status_code == 404


def test_expurgo_de_organizacao_encerrada_e_orfaos(
    cenario: Cenario, ingestion_engine: Engine, tmp_path: Path
) -> None:
    admin_a = _cliente(cenario, cenario.admin_a.email, tmp_path)
    admin_b = _cliente(cenario, cenario.admin_b.email, tmp_path)
    plataforma = _cliente(cenario, cenario.plataforma.email, tmp_path)
    dossie = admin_a.post("/api/v1/dossies", json={"titulo": "Dossiê a expurgar"}).json()["id"]
    _documento(admin_a, dossie, "anexo", b"dado da organizacao A")
    dossie_b = admin_b.post("/api/v1/dossies", json={"titulo": "Dossiê de B"}).json()["id"]
    _documento(admin_b, dossie_b, "anexo-b", b"dado da organizacao B")
    fatura = {"mes_referencia": "2026-10-01", "valor_brl": "900.00", "vencimento": "2026-11-10"}
    plataforma.post(f"/api/v1/admin/organizacoes/{cenario.org_a}/faturas", json=fatura)
    admin_a.post(
        "/api/v1/organizacao/encerramento", json={"confirmacao": _slug(cenario, cenario.org_a)}
    )
    assert (
        plataforma.post(f"/api/v1/admin/organizacoes/{cenario.org_a}/encerramento").status_code
        == 200
    )
    storage = LocalStorage(tmp_path)
    # Antes de purge_after: nada é apagado.
    manutencao.executar(ingestion_engine, storage)
    assert (tmp_path / str(cenario.org_a)).is_dir()
    with cenario.admin_engine.begin() as c:
        c.execute(
            text("UPDATE core.organizations SET purge_after = current_date - 1 WHERE id = :o"),
            {"o": cenario.org_a},
        )
    # Órfão antigo na organização B (arquivo sem registro): só relatado por padrão.
    orfao = "f" * 64
    (tmp_path / str(cenario.org_b) / orfao).write_bytes(b"sem registro")
    futuro = time.time() + 2 * DIA
    res = manutencao.executar(ingestion_engine, storage, agora=futuro)
    assert res.organizacoes_expurgadas == 1
    assert not (tmp_path / str(cenario.org_a)).exists(), "diretório da organização expurgado"
    assert res.orfaos_encontrados == 1 and res.orfaos_removidos == 0
    assert (tmp_path / str(cenario.org_b) / orfao).exists()
    res = manutencao.executar(ingestion_engine, storage, agora=futuro, remover_orfaos=True)
    assert res.orfaos_removidos == 1
    assert not (tmp_path / str(cenario.org_b) / orfao).exists()
    assert [p.name for p in (tmp_path / str(cenario.org_b)).iterdir()], "arquivo vivo de B fica"
    with cenario.admin_engine.connect() as c:
        org = c.execute(
            text("SELECT purged_at, status FROM core.organizations WHERE id = :o"),
            {"o": cenario.org_a},
        ).one()
        assert org.purged_at is not None and org.status == "encerrada"
        for tabela in ("workspace.dossiers", "workspace.documents", "core.memberships"):
            assert (
                c.execute(
                    text(f"SELECT count(*) FROM {tabela} WHERE organization_id = :o"),
                    {"o": cenario.org_a},
                ).scalar()
                == 0
            ), tabela
        assert (
            c.execute(
                text("SELECT count(*) FROM core.invoices WHERE organization_id = :o"),
                {"o": cenario.org_a},
            ).scalar()
            == 1
        ), "faturas ficam (obrigação fiscal)"
        assert (
            c.execute(
                text("SELECT count(*) FROM workspace.dossiers WHERE organization_id = :o"),
                {"o": cenario.org_b},
            ).scalar()
            == 1
        ), "outra organização intacta"


def test_worker_nao_acessa_workspace_diretamente(ingestion_engine: Engine) -> None:
    with pytest.raises(ProgrammingError), ingestion_engine.connect() as c:
        c.execute(text("SELECT count(*) FROM workspace.exports"))
