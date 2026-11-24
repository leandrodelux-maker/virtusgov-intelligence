"""Administração SaaS no PostgreSQL 17 real (dados SINTÉTICOS de teste).

Critérios do prompt 14: privilégios, limites, mudança de plano e publicação sem vazamento de
documento privado; e ainda onboarding, cobrança manual, marca, exportação e encerramento.
"""

import io
import json
import secrets
import uuid
import zipfile
from datetime import date
from pathlib import Path
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError

from tests.db.cenarios import SENHA, Cenario, entrar
from virtusgov.api.context import set_context
from virtusgov.ids import new_id
from virtusgov.security import passwords
from virtusgov.storage import LocalStorage

PNG_1X1 = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00"
    b"\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\x0f\x00\x01\x01\x01\x00\x18\xdd\x8d\xb4\x00"
    b"\x00\x00\x00IEND\xaeB`\x82"
)
SEGREDOS = ("SIGILOSO-XYZ", "SEGREDO-123", "JUSTIFICATIVA-INTERNA-777", "NOVO-SIGILO")


def _cliente(cenario: Cenario, email: str, tmp: Path) -> TestClient:
    client = cenario.client()
    client.app.state.storage = LocalStorage(tmp)  # type: ignore[attr-defined]
    entrar(client, email)
    return client


def _membro(cenario: Cenario, papel: str) -> str:
    email = f"{papel}.{secrets.token_hex(4)}@teste.gov.br"
    uid = new_id()
    with cenario.admin_engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO core.users (id, email_normalized, display_name, password_hash) "
                "VALUES (:i, :e, 'Membro Teste', :h)"
            ),
            {"i": uid, "e": email, "h": passwords.hash_password(SENHA)},
        )
        c.execute(
            text(
                "INSERT INTO core.memberships (organization_id, user_id, role) VALUES (:o, :u, :r)"
            ),
            {"o": cenario.org_a, "u": uid, "r": papel},
        )
    return email


def _slug(cenario: Cenario, org: uuid.UUID) -> str:
    with cenario.admin_engine.connect() as c:
        return str(
            c.execute(
                text("SELECT slug FROM core.organizations WHERE id = :o"), {"o": org}
            ).scalar()
        )


def _plano_minimo(plataforma: TestClient) -> None:
    r = plataforma.put(
        "/api/v1/admin/planos/minimo",
        json={
            "codigo": "minimo",
            "nome": "Mínimo",
            "max_membros": 3,
            "max_dossies": 1,
            "max_armazenamento_mb": 1,
            "max_assinaturas_alerta": 1,
            "max_orcamento_ia_usd": "5.00",
        },
    )
    assert r.status_code == 200, r.text


def _upload(client: TestClient, dossie: str, doc: str, nome: str, data: bytes) -> Any:
    return client.post(
        f"/api/v1/dossies/{dossie}/documentos/{doc}/versoes",
        params={"nome": nome},
        content=data,
        headers={"Content-Type": "application/octet-stream"},
    )


def test_limites_e_mudanca_de_plano(cenario: Cenario, tmp_path: Path) -> None:
    plataforma = _cliente(cenario, cenario.plataforma.email, tmp_path)
    admin = _cliente(cenario, cenario.admin_a.email, tmp_path)
    _plano_minimo(plataforma)
    mudar = f"/api/v1/admin/organizacoes/{cenario.org_a}/plano"
    r = plataforma.put(mudar, json={"plano": "minimo", "motivo": "Teste de limite"})
    assert r.status_code == 200 and r.json()["plano"]["codigo"] == "minimo"

    assert admin.post("/api/v1/dossies", json={"titulo": "Dossiê 1"}).status_code == 201
    excedido = admin.post("/api/v1/dossies", json={"titulo": "Dossiê 2"})
    assert excedido.status_code == 409 and excedido.json()["codigo"] == "limite_do_plano"
    assert "1 dossiês" in excedido.json()["detail"]
    # 2 membros + 1 convite = 3 (limite); o próximo convite é recusado.
    convite = {"email": "novo1@teste.gov.br", "papel": "analista"}
    assert admin.post("/api/v1/organizacao/convites", json=convite).status_code == 201
    outro = admin.post(
        "/api/v1/organizacao/convites", json={**convite, "email": "novo2@teste.gov.br"}
    )
    assert outro.status_code == 409 and outro.json()["codigo"] == "limite_do_plano"
    # Armazenamento: 1 MB; arquivo de 1,2 MB recusado e NÃO fica gravado no disco.
    dossie = admin.get("/api/v1/dossies").json()[0]["id"]
    doc = admin.post(
        f"/api/v1/dossies/{dossie}/documentos", json={"tipo": "outro", "titulo": "Grande"}
    ).json()["id"]
    grande = _upload(admin, dossie, doc, "grande.txt", b"x" * 1_200_000)
    assert grande.status_code == 409 and grande.json()["codigo"] == "limite_do_plano"
    assert not any(p.is_file() for p in tmp_path.rglob("*")), "arquivo órfão removido"
    ia = admin.put(
        "/api/v1/ia/configuracao",
        json={"habilitada": True, "aceite_politica": True, "orcamento_mensal_usd": "10.00"},
    )
    assert ia.status_code == 409 and "USD 5.00" in ia.json()["detail"]
    assinatura = {"nome": "Alerta 1", "tipos": ["pncp.contratacao"], "frequencia": "imediata"}
    assert admin.post("/api/v1/alertas/assinaturas", json=assinatura).status_code == 201
    assert (
        admin.post(
            "/api/v1/alertas/assinaturas", json={**assinatura, "nome": "Alerta 2"}
        ).status_code
        == 409
    )

    # Upgrade libera; downgrade com uso acima do limite registra o excesso e bloqueia novos.
    plataforma.put(mudar, json={"plano": "piloto", "motivo": "Upgrade"})
    assert admin.post("/api/v1/dossies", json={"titulo": "Dossiê 2"}).status_code == 201
    down = plataforma.put(mudar, json={"plano": "minimo", "motivo": "Downgrade"}).json()
    assert "dossiês: 2 de 1" in down["acima_do_limite"]
    assert admin.post("/api/v1/dossies", json={"titulo": "Dossiê 3"}).status_code == 409
    propria = admin.get("/api/v1/organizacao/assinatura").json()
    assert propria["uso"]["dossies"] == 2 and propria["plano"]["codigo"] == "minimo"
    with cenario.admin_engine.connect() as c:
        historico = c.execute(
            text(
                "SELECT to_plan, over_limit FROM core.plan_changes WHERE organization_id = :o "
                "ORDER BY changed_at"
            ),
            {"o": cenario.org_a},
        ).all()
    assert [h.to_plan for h in historico] == ["minimo", "piloto", "minimo"]
    assert historico[-1].over_limit["acima_do_limite"]


def test_privilegios_cobranca_e_suspensao(cenario: Cenario, tmp_path: Path) -> None:
    plataforma = _cliente(cenario, cenario.plataforma.email, tmp_path)
    admin_a = _cliente(cenario, cenario.admin_a.email, tmp_path)
    admin_b = _cliente(cenario, cenario.admin_b.email, tmp_path)
    leitor = _cliente(cenario, cenario.leitor_a.email, tmp_path)
    assert admin_a.get("/api/v1/admin/planos").status_code == 403
    assert (
        admin_a.put(
            f"/api/v1/admin/organizacoes/{cenario.org_a}/plano",
            json={"plano": "piloto", "motivo": "auto"},
        ).status_code
        == 403
    )
    assert leitor.get("/api/v1/organizacao/faturas").status_code == 403
    assert (
        leitor.put("/api/v1/organizacao/marca", json={"cor_primaria": "#000000"}).status_code == 403
    )
    fatura = {"mes_referencia": "2026-11-01", "valor_brl": "1500.00", "vencimento": "2026-12-10"}
    url = f"/api/v1/admin/organizacoes/{cenario.org_a}/faturas"
    criada = plataforma.post(url, json=fatura)
    assert criada.status_code == 201 and criada.json()["valor_brl"] == "1500.00"
    assert plataforma.post(url, json=fatura).status_code == 409, "um lançamento por mês"
    assert plataforma.post(url, json={**fatura, "mes_referencia": "2026-11-15"}).status_code == 422
    fid = criada.json()["id"]
    paga = plataforma.patch(
        f"/api/v1/admin/faturas/{fid}", json={"status": "paga", "referencia_pagamento": "OB 123"}
    )
    assert paga.status_code == 200 and paga.json()["status"] == "paga"
    assert (
        plataforma.patch(f"/api/v1/admin/faturas/{fid}", json={"status": "cancelada"}).status_code
        == 409
    )
    assert [f["id"] for f in admin_a.get("/api/v1/organizacao/faturas").json()] == [fid]
    # P35: a plataforma lista as faturas de uma organização; admin da organização não.
    assert [f["id"] for f in plataforma.get(url).json()] == [fid]
    assert admin_a.get(url).status_code == 403
    assert plataforma.get(f"/api/v1/admin/organizacoes/{cenario.org_b}/faturas").json() == []
    # P35: lista de usuários da plataforma, com busca e paginação por e-mail.
    usuarios = plataforma.get("/api/v1/admin/usuarios", params={"busca": cenario.admin_a.email})
    assert usuarios.status_code == 200
    achado = usuarios.json()
    assert [u["email"] for u in achado] == [cenario.admin_a.email]
    assert achado[0]["organizacoes_ativas"] == 1 and achado[0]["mfa_ativo"] is False
    assert "password_hash" not in usuarios.text
    pagina = plataforma.get("/api/v1/admin/usuarios", params={"limite": 2}).json()
    seguinte = plataforma.get(
        "/api/v1/admin/usuarios", params={"limite": 2, "apos": pagina[-1]["email"]}
    ).json()
    assert len(pagina) == 2 and all(u["email"] > pagina[-1]["email"] for u in seguinte)
    assert admin_a.get("/api/v1/admin/usuarios").status_code == 403
    assert admin_b.get("/api/v1/organizacao/faturas").json() == [], "isolamento entre orgs"
    # Suspensão bloqueia o acesso da organização; reativação devolve.
    status_url = f"/api/v1/admin/organizacoes/{cenario.org_a}/status"
    assert (
        plataforma.put(
            status_url, json={"status": "suspensa", "motivo": "Inadimplência"}
        ).status_code
        == 200
    )
    assert admin_a.get("/api/v1/organizacao/assinatura").status_code != 200
    assert admin_a.post("/api/v1/dossies", json={"titulo": "Bloqueado"}).status_code in {403, 404}
    plataforma.put(status_url, json={"status": "ativa", "motivo": "Regularizado"})
    assert admin_a.get("/api/v1/organizacao/assinatura").status_code == 200


def test_publicacao_sem_vazamento_de_documento_privado(
    cenario: Cenario, tmp_path: Path, runtime_engine: Engine
) -> None:
    admin = _cliente(cenario, cenario.admin_a.email, tmp_path)
    revisor = _cliente(cenario, _membro(cenario, "controle_interno"), tmp_path)
    anonimo = cenario.client()
    dossie = admin.post("/api/v1/dossies", json={"titulo": "Custeio da atenção básica"}).json()[
        "id"
    ]
    doc = admin.post(
        f"/api/v1/dossies/{dossie}/documentos",
        json={"tipo": "extrato_bancario", "titulo": "Extrato SIGILOSO-XYZ"},
    ).json()
    assert (
        _upload(
            admin, dossie, doc["id"], "extrato.txt", b"Saldo SEGREDO-123 conta 0001"
        ).status_code
        == 201
    )
    admin.post(
        f"/api/v1/dossies/{dossie}/elegibilidade",
        json={
            "despesa": "Combustível",
            "status": "condicionado",
            "justificativa": "JUSTIFICATIVA-INTERNA-777 depende do plano.",
        },
    )
    pub = admin.post(
        "/api/v1/publicacoes", json={"dossie_id": dossie, "titulo": "Resumo do custeio"}
    ).json()
    rascunho = json.dumps(pub["projecao"], ensure_ascii=False)
    assert not any(s in rascunho for s in SEGREDOS)
    assert doc["id"] not in rascunho and "extrato.txt" not in rascunho
    slug = _slug(cenario, cenario.org_a)
    assert anonimo.get(f"/api/v1/publico/{slug}").json()["publicacoes"] == []
    pid = pub["id"]
    assert admin.post(f"/api/v1/publicacoes/{pid}/aprovar", json={}).status_code == 409
    assert admin.post(f"/api/v1/publicacoes/{pid}/enviar").status_code == 200
    proprio = admin.post(f"/api/v1/publicacoes/{pid}/aprovar", json={})
    assert proprio.status_code == 403 and proprio.json()["codigo"] == "aprovacao_pelo_autor"
    aprovada = revisor.post(f"/api/v1/publicacoes/{pid}/aprovar", json={"nota": "Conferido"})
    assert aprovada.status_code == 200 and aprovada.json()["status"] == "publicada"
    # P35: quem preparou e quem revisou ficam visíveis para a organização (quatro olhos).
    assert aprovada.json()["preparada_por_id"] == str(cenario.admin_a.id)
    assert aprovada.json()["preparada_por"] == "Admin A"
    assert aprovada.json()["revisada_por"] == "Membro Teste"
    # P36: o portal com publicação no ar entra na lista pública (mapa do site).
    portais = anonimo.get("/api/v1/publico/portais")
    assert portais.status_code == 200
    assert slug in {p["slug"] for p in portais.json()}
    assert _slug(cenario, cenario.org_b) not in {p["slug"] for p in portais.json()}
    # Mudança no dossiê depois da publicação não vaza: a projeção é congelada.
    novo = admin.post(
        f"/api/v1/dossies/{dossie}/documentos", json={"tipo": "outro", "titulo": "NOVO-SIGILO"}
    ).json()
    assert novo["id"]
    portal = anonimo.get(f"/api/v1/publico/{slug}")
    assert portal.status_code == 200
    corpo = portal.text
    assert len(portal.json()["publicacoes"]) == 1 and "Resumo do custeio" in corpo
    assert not any(s in corpo for s in SEGREDOS)
    assert "storage_key" not in corpo and doc["id"] not in corpo
    assert (
        anonimo.get(f"/api/v1/publico/{_slug(cenario, cenario.org_b)}").json()["publicacoes"] == []
    )
    # Nem o papel runtime publica por UPDATE direto, nem escreve no portal.
    with runtime_engine.begin() as c:
        set_context(c, user=cenario.admin_a.id, organization=cenario.org_a)
        alterada = c.execute(
            text("UPDATE workspace.publications SET status = 'rascunho' WHERE id = :i"),
            {"i": pid},
        ).rowcount
    assert alterada == 0, "publicação aprovada é invisível para UPDATE direto (RLS)"
    assert revisor.get("/api/v1/publicacoes").json()[0]["status"] == "publicada"
    with pytest.raises(DBAPIError) as exc, runtime_engine.begin() as c:
        set_context(c, user=cenario.admin_a.id, organization=cenario.org_a)
        c.execute(text("DELETE FROM public_data.portal_publications"))
    assert isinstance(exc.value.orig, psycopg.errors.InsufficientPrivilege)
    retirada = revisor.post(f"/api/v1/publicacoes/{pid}/retirar")
    assert retirada.status_code == 200 and retirada.json()["status"] == "retirada"
    assert anonimo.get(f"/api/v1/publico/{slug}").json()["publicacoes"] == []
    assert slug not in {p["slug"] for p in anonimo.get("/api/v1/publico/portais").json()}


def test_onboarding_por_solicitacao(cenario: Cenario, tmp_path: Path) -> None:
    anonimo = cenario.client()
    base = {
        "instituicao": "Fundo Municipal de Saúde (TESTE)",
        "tipo": "fundo",
        "cnpj": "11.804.208/0001-80",
        "contato_nome": "Gestora Teste",
        "contato_email": f"gestora.{secrets.token_hex(3)}@teste.gov.br",
        "consentimento": True,
    }
    assert (
        anonimo.post(
            "/api/v1/onboarding/solicitacoes", json={**base, "consentimento": False}
        ).status_code
        == 422
    )
    assert (
        anonimo.post(
            "/api/v1/onboarding/solicitacoes", json={**base, "cnpj": "11.804.208/0001-81"}
        ).status_code
        == 422
    )
    assert anonimo.post("/api/v1/onboarding/solicitacoes", json=base).status_code == 202
    admin_a = _cliente(cenario, cenario.admin_a.email, tmp_path)
    assert admin_a.get("/api/v1/admin/solicitacoes").status_code == 403
    plataforma = _cliente(cenario, cenario.plataforma.email, tmp_path)
    sol = next(
        s
        for s in plataforma.get("/api/v1/admin/solicitacoes").json()
        if s["contato_email"] == base["contato_email"]
    )
    assert sol["cnpj"] == "11804208000180" and sol["status"] == "pendente"
    slug = f"fms-teste-{secrets.token_hex(3)}"
    dec = plataforma.post(
        f"/api/v1/admin/solicitacoes/{sol['id']}/decisao", json={"decisao": "aprovar", "slug": slug}
    )
    assert dec.status_code == 200 and dec.json()["status"] == "aprovada"
    assert cenario.mailer.sent[-1].to == base["contato_email"], "convite ao administrador"
    org = dec.json()["organizacao_id"]
    assinatura = plataforma.get(f"/api/v1/admin/organizacoes/{org}/assinatura").json()
    assert assinatura["plano"]["codigo"] == "piloto"
    assert (
        plataforma.post(
            f"/api/v1/admin/solicitacoes/{sol['id']}/decisao", json={"decisao": "rejeitar"}
        ).status_code
        == 409
    )


def test_marca_logo_publica(cenario: Cenario, tmp_path: Path) -> None:
    admin = _cliente(cenario, cenario.admin_a.email, tmp_path)
    marca = admin.put(
        "/api/v1/organizacao/marca", json={"nome_exibicao": "FMS Teste", "cor_primaria": "#087E8B"}
    )
    assert marca.status_code == 200 and marca.json()["cor_primaria"] == "#087E8B"
    corpo = {"content": PNG_1X1, "headers": {"Content-Type": "application/octet-stream"}}
    assert admin.get("/api/v1/organizacao/marca/logo").status_code == 404
    assert admin.put("/api/v1/organizacao/marca/logo", **corpo).json()["tem_logo"] is True
    # P35: membros leem a logo sem depender do portal público.
    leitor = _cliente(cenario, cenario.leitor_a.email, tmp_path)
    propria = leitor.get("/api/v1/organizacao/marca/logo")
    assert propria.status_code == 200 and propria.content == PNG_1X1
    assert propria.headers["cache-control"].startswith("private")
    outra = _cliente(cenario, cenario.admin_b.email, tmp_path)
    assert outra.get("/api/v1/organizacao/marca/logo").status_code == 404, "isolamento"
    sessao = leitor.get("/api/v1/sessao").json()
    assert sessao["organizacoes"][0]["slug"] == _slug(cenario, cenario.org_a)
    assert (
        admin.put(
            "/api/v1/organizacao/marca/logo",
            content=b"texto qualquer",
            headers={"Content-Type": "application/octet-stream"},
        ).status_code
        == 415
    )
    grande = PNG_1X1 + b"0" * (300 * 1024)
    assert (
        admin.put(
            "/api/v1/organizacao/marca/logo",
            content=grande,
            headers={"Content-Type": "application/octet-stream"},
        ).status_code
        == 413
    )
    anonimo = cenario.client()
    anonimo.app.state.storage = LocalStorage(tmp_path)  # type: ignore[attr-defined]
    slug = _slug(cenario, cenario.org_a)
    portal = anonimo.get(f"/api/v1/publico/{slug}").json()
    assert portal["nome"] == "FMS Teste" and portal["tem_logo"] is True
    logo = anonimo.get(f"/api/v1/publico/{slug}/logo")
    assert logo.status_code == 200 and logo.content == PNG_1X1
    assert logo.headers["content-type"] == "image/png"


def test_exportacao_e_encerramento_com_retencao(cenario: Cenario, tmp_path: Path) -> None:
    admin_a = _cliente(cenario, cenario.admin_a.email, tmp_path)
    admin_b = _cliente(cenario, cenario.admin_b.email, tmp_path)
    plataforma = _cliente(cenario, cenario.plataforma.email, tmp_path)
    admin_b.post("/api/v1/dossies", json={"titulo": "Dossiê de B"})
    dossie = admin_a.post("/api/v1/dossies", json={"titulo": "Dossiê de A"}).json()["id"]
    doc = admin_a.post(
        f"/api/v1/dossies/{dossie}/documentos",
        json={"tipo": "parecer", "titulo": "Parecer", "retencao_ate": "2031-12-31"},
    ).json()["id"]
    assert _upload(admin_a, dossie, doc, "parecer.txt", b"conteudo do parecer").status_code == 201
    leitor = _cliente(cenario, cenario.leitor_a.email, tmp_path)
    assert leitor.get("/api/v1/organizacao/exportacao").status_code == 403
    exp = admin_a.get("/api/v1/organizacao/exportacao")
    assert exp.status_code == 200 and exp.headers["content-type"] == "application/zip"
    z = zipfile.ZipFile(io.BytesIO(exp.content))
    dossies = json.loads(z.read("dados/dossies.json"))
    assert [d["title"] for d in dossies] == ["Dossiê de A"], "só os dados da própria organização"
    arquivo = next(n for n in z.namelist() if n.startswith("arquivos/"))
    assert z.read(arquivo) == b"conteudo do parecer"
    manifesto = json.loads(z.read("manifesto.json"))
    assert arquivo in manifesto["arquivos"]
    # Encerramento: confirmação, execução pela plataforma, retenção respeitada, nada apagado.
    sem_pedido = plataforma.post(f"/api/v1/admin/organizacoes/{cenario.org_b}/encerramento")
    assert sem_pedido.status_code == 409
    assert (
        admin_a.post("/api/v1/organizacao/encerramento", json={"confirmacao": "errado"}).status_code
        == 422
    )
    pedido = admin_a.post(
        "/api/v1/organizacao/encerramento", json={"confirmacao": _slug(cenario, cenario.org_a)}
    )
    assert pedido.status_code == 200 and pedido.json()["solicitado_em"]
    enc = plataforma.post(f"/api/v1/admin/organizacoes/{cenario.org_a}/encerramento")
    assert enc.status_code == 200
    assert date.fromisoformat(enc.json()["expurgo_apos"]) == date(2031, 12, 31)
    assert admin_a.get("/api/v1/organizacao/assinatura").status_code != 200
    with cenario.admin_engine.connect() as c:
        restantes = c.execute(
            text("SELECT count(*) FROM workspace.dossiers WHERE organization_id = :o"),
            {"o": cenario.org_a},
        ).scalar()
    assert restantes == 1, "encerrar não apaga dados antes da retenção"


def test_metricas_de_operacao_so_para_a_plataforma(cenario: Cenario, tmp_path: Path) -> None:
    plataforma = _cliente(cenario, cenario.plataforma.email, tmp_path)
    admin = _cliente(cenario, cenario.admin_a.email, tmp_path)
    assert admin.get("/api/v1/admin/operacao").status_code == 403
    m = plataforma.get("/api/v1/admin/operacao")
    assert m.status_code == 200, m.text
    banco = m.json()["banco"]
    assert banco["banco_bytes"] > 0 and banco["organizacoes"]["ativa"] >= 2
    assert {"fila", "dead_letters_7d", "fontes", "alertas", "ia_gasto_mes_usd"} <= set(banco)
    assert "p95_ms" in m.json()["processo_api"]
