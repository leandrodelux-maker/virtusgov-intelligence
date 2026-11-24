"""Dossiês pela API (PostgreSQL 17 real; armazenamento em diretório temporário)."""

import hashlib
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from tests.db.cenarios import Cenario, entrar
from tests.db.test_api_emendas import CNPJ_FMS
from virtusgov.storage import LocalStorage

PDF_V1 = b"%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF versao 1"
PDF_V2 = b"%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF versao 2 revisada"


def _cliente(cenario: Cenario, email: str, tmp: Path, **extra: object) -> TestClient:
    client = cenario.client(**extra)
    client.app.state.storage = LocalStorage(tmp)  # type: ignore[attr-defined]
    entrar(client, email)
    return client


def _upload(client: TestClient, dossie: str, doc: str, nome: str, data: bytes) -> Any:
    return client.post(
        f"/api/v1/dossies/{dossie}/documentos/{doc}/versoes",
        params={"nome": nome},
        content=data,
        headers={"Content-Type": "application/octet-stream"},
    )


def test_caso_piloto_plano_ausente_e_despesa_condicionada(
    com_piloto: Cenario,
    tmp_path: Path,
) -> None:
    c = _cliente(com_piloto, com_piloto.admin_a.email, tmp_path)
    emenda = c.get("/api/v1/emendas", params={"cnpj": CNPJ_FMS}).json()["items"][0]
    dossie = c.post(
        "/api/v1/dossies",
        json={
            "titulo": "Emenda 71100002 — FMS Moiporá",
            "emenda_id": emenda["id"],
            "ano": 2025,
            "cnpj_favorecido": CNPJ_FMS,
        },
    ).json()
    rel = c.get(f"/api/v1/dossies/{dossie['id']}").json()
    assert rel["plano_status"] == "nao_registrado"
    assert any("Plano de trabalho não anexado" in r for r in rel["ressalvas"])
    assert rel["valores"]["pagamento_federal"] == "227282.00"
    assert rel["valores"]["creditos_conciliados"] is None

    sem_evidencia = c.post(
        f"/api/v1/dossies/{dossie['id']}/elegibilidade",
        json={
            "despesa": "Aquisição de combustível",
            "status": "confirmado_documentalmente",
            "justificativa": "Ação 2E89 indica custeio da atenção especializada.",
        },
    )
    assert sem_evidencia.status_code == 422
    assert sem_evidencia.json()["codigo"] == "evidencia_obrigatoria"

    ok = c.post(
        f"/api/v1/dossies/{dossie['id']}/elegibilidade",
        json={
            "despesa": "Aquisição de combustível",
            "elemento": "3.3.90.30",
            "status": "condicionado",
            "justificativa": "Depende do plano de trabalho aprovado, ainda não fornecido.",
        },
    )
    assert ok.status_code == 201
    rel = c.get(f"/api/v1/dossies/{dossie['id']}").json()
    assert rel["matriz"][0]["status"] == "condicionado"
    assert any("combustível" in r and "sem autorização documental" in r for r in rel["ressalvas"])
    assert all(
        "autorizad" not in r.lower() or "sem autorização" in r.lower() for r in rel["ressalvas"]
    )
    csv = c.get(f"/api/v1/dossies/{dossie['id']}/relatorio.csv")
    assert csv.status_code == 200 and "condicionado" in csv.content.decode("utf-8-sig")


def test_versionamento_hash_e_download_autorizado(cenario: Cenario, tmp_path: Path) -> None:
    c = _cliente(cenario, cenario.admin_a.email, tmp_path)
    d = c.post("/api/v1/dossies", json={"titulo": "Dossiê de teste"}).json()["id"]
    doc = c.post(
        f"/api/v1/dossies/{d}/documentos", json={"tipo": "plano_trabalho", "titulo": "Plano"}
    ).json()["id"]
    v1 = _upload(c, d, doc, "../../etc/plano.pdf", PDF_V1)
    v2 = _upload(c, d, doc, "plano-revisado.pdf", PDF_V2)
    assert v1.status_code == v2.status_code == 201
    assert v1.json()["versao"] == 1 and v2.json()["versao"] == 2
    assert v1.json()["nome_original"] == "plano.pdf", "nome sanitizado (sem caminho)"
    assert v1.json()["sha256"] == hashlib.sha256(PDF_V1).hexdigest()
    baixado = c.get(f"/api/v1/dossies/{d}/documentos/{doc}/versoes/1/arquivo")
    assert baixado.status_code == 200 and baixado.content == PDF_V1
    assert baixado.headers["x-content-type-options"] == "nosniff"
    assert "attachment" in baixado.headers["content-disposition"]
    # Arquivo gravado com chave aleatória, sem o nome do usuário no caminho.
    arquivos = [p for p in tmp_path.rglob("*") if p.is_file()]
    assert len(arquivos) == 2 and all("plano" not in p.name for p in arquivos)


def test_arquivo_invalido_e_grande_demais(cenario: Cenario, tmp_path: Path) -> None:
    c = _cliente(cenario, cenario.admin_a.email, tmp_path, upload_max_bytes=64)
    d = c.post("/api/v1/dossies", json={"titulo": "Dossiê arquivos"}).json()["id"]
    doc = c.post(
        f"/api/v1/dossies/{d}/documentos", json={"tipo": "comprovante", "titulo": "Nota"}
    ).json()["id"]
    falso = _upload(c, d, doc, "nota.pdf", b"MZ\x90\x00 executavel disfarcado")
    assert falso.status_code == 415 and falso.json()["codigo"] == "arquivo_recusado"
    grande = _upload(c, d, doc, "nota.pdf", b"%PDF-" + b"x" * 200)
    assert grande.status_code == 413
    assert not any(p.is_file() for p in tmp_path.rglob("*")), "nada gravado"


def test_outra_organizacao_nao_acessa_dossie_nem_arquivo(cenario: Cenario, tmp_path: Path) -> None:
    a = _cliente(cenario, cenario.admin_a.email, tmp_path)
    b = _cliente(cenario, cenario.admin_b.email, tmp_path)
    d = a.post("/api/v1/dossies", json={"titulo": "Privado de A"}).json()["id"]
    doc = a.post(
        f"/api/v1/dossies/{d}/documentos", json={"tipo": "parecer", "titulo": "Parecer"}
    ).json()["id"]
    assert _upload(a, d, doc, "parecer.pdf", PDF_V1).status_code == 201
    assert b.get(f"/api/v1/dossies/{d}").status_code == 404
    assert b.get(f"/api/v1/dossies/{d}/documentos/{doc}/versoes/1/arquivo").status_code == 404
    assert _upload(b, d, doc, "x.pdf", PDF_V2).status_code == 404
    assert (
        b.post(
            f"/api/v1/dossies/{d}/lancamentos",
            json={"data": "2025-12-10", "descricao": "invasão", "tipo": "credito", "valor": "1.00"},
        ).status_code
        == 404
    )
    assert b.get("/api/v1/dossies").json() == []


def test_decimal_conciliacao_e_evidencia_documental(cenario: Cenario, tmp_path: Path) -> None:
    c = _cliente(cenario, cenario.admin_a.email, tmp_path)
    d = c.post("/api/v1/dossies", json={"titulo": "Dossiê valores"}).json()["id"]
    ids = [
        c.post(
            f"/api/v1/dossies/{d}/lancamentos",
            json={"data": "2025-12-10", "descricao": f"Crédito {v}", "tipo": "credito", "valor": v},
        ).json()["id"]
        for v in ("0.10", "0.20")
    ]
    assert (
        c.post(
            f"/api/v1/dossies/{d}/lancamentos",
            json={
                "data": "2025-12-10",
                "descricao": "valor inválido",
                "tipo": "debito",
                "valor": "1.234",
            },
        ).status_code
        == 422
    )
    assert (
        c.post(
            f"/api/v1/dossies/{d}/conciliacoes",
            json={
                "lancamento_id": ids[0],
                "documento_financeiro": "257001000012025OB070620",
                "status": "conciliado",
            },
        ).status_code
        == 201
    )
    rel = c.get(f"/api/v1/dossies/{d}").json()
    assert rel["valores"]["creditos_registrados"] == "0.30"
    assert rel["valores"]["creditos_conciliados"] == "0.10"

    plano = c.post(
        f"/api/v1/dossies/{d}/documentos",
        json={"tipo": "plano_trabalho", "titulo": "Plano aprovado"},
    ).json()["id"]
    vazio = c.post(
        f"/api/v1/dossies/{d}/elegibilidade",
        json={
            "despesa": "Material de consumo",
            "status": "confirmado_documentalmente",
            "justificativa": "Previsto no plano aprovado, item 3.",
            "documento_evidencia_id": plano,
        },
    )
    assert vazio.status_code == 422, "evidência sem arquivo não confirma"
    _upload(c, d, plano, "plano.pdf", PDF_V1)
    ok = c.post(
        f"/api/v1/dossies/{d}/elegibilidade",
        json={
            "despesa": "Material de consumo",
            "status": "confirmado_documentalmente",
            "justificativa": "Previsto no plano aprovado, item 3.",
            "documento_evidencia_id": plano,
        },
    )
    assert ok.status_code == 201
    aprovado_sem_doc = c.put(
        f"/api/v1/dossies/{d}/plano",
        json={"objeto": "Custeio da atenção especializada", "status_aprovacao": "aprovado"},
    )
    assert aprovado_sem_doc.status_code == 422


def test_leitor_nao_cria_dossie(cenario: Cenario, tmp_path: Path) -> None:
    c = _cliente(cenario, cenario.leitor_a.email, tmp_path)
    assert c.post("/api/v1/dossies", json={"titulo": "Tentativa"}).status_code == 403
