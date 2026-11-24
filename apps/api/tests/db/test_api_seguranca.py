"""Fluxos de autenticação, autorização e isolamento pela API, com PostgreSQL 17 real."""

import base64
import re
import secrets
import time
import uuid

from cryptography.hazmat.primitives.hashes import SHA1
from cryptography.hazmat.primitives.twofactor.totp import TOTP
from fastapi.testclient import TestClient
from sqlalchemy import text

from tests.db.cenarios import BASE, SENHA, Cenario, entrar, token_do_email
from virtusgov.api.context import COOKIE_NAME

# ------------------------------------------------------------------ login e sessão


def test_login_define_cookie_seguro_e_organizacao_unica(cenario: Cenario) -> None:
    client = cenario.client()
    resp = client.post("/api/v1/auth/login", json={"email": cenario.admin_a.email, "senha": SENHA})
    assert resp.status_code == 200
    cookie = resp.headers["set-cookie"]
    assert cookie.startswith(f"{COOKIE_NAME}=")
    for attr in ("HttpOnly", "Secure", "SameSite=lax", "Path=/"):
        assert attr.lower() in cookie.lower()
    body = resp.json()
    assert body["organizacao_ativa"] == str(cenario.org_a)
    assert body["papel"] == "admin_org"
    assert "membros.gerenciar" in body["permissoes"]
    assert body["mfa_pendente"] is False


def test_credenciais_invalidas_tem_mesma_resposta(cenario: Cenario) -> None:
    client = cenario.client()
    errada = client.post(
        "/api/v1/auth/login", json={"email": cenario.admin_a.email, "senha": "senha errada demais"}
    )
    inexistente = client.post(
        "/api/v1/auth/login", json={"email": "ninguem@teste.gov.br", "senha": "qualquer coisa 1"}
    )
    assert errada.status_code == inexistente.status_code == 401
    assert errada.json()["detail"] == inexistente.json()["detail"]
    assert "set-cookie" not in errada.headers


def test_rate_limit_de_login_por_email(cenario: Cenario) -> None:
    client = cenario.client()
    payload = {"email": cenario.leitor_a.email, "senha": "tentativa errada 123"}
    codes = [client.post("/api/v1/auth/login", json=payload).status_code for _ in range(6)]
    assert codes[:5] == [401] * 5
    assert codes[5] == 429
    ultimo = client.post("/api/v1/auth/login", json=payload)
    assert ultimo.headers["retry-after"] == "900"


def test_conta_bloqueada_nao_entra_nem_com_senha_correta(cenario: Cenario) -> None:
    with cenario.admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE core.users SET locked_until = now() + interval '10 minutes' WHERE id = :u"
            ),
            {"u": cenario.leitor_a.id},
        )
    client = cenario.client()
    resp = client.post("/api/v1/auth/login", json={"email": cenario.leitor_a.email, "senha": SENHA})
    assert resp.status_code == 401


def test_csrf_obrigatorio_em_requisicao_autenticada(cenario: Cenario) -> None:
    client = cenario.client()
    entrar(client, cenario.admin_a.email)
    token = client.headers.pop("X-CSRF-Token")
    sem = client.post("/api/v1/buscas-salvas", json={"nome": "x", "modulo": "emendas"})
    assert sem.status_code == 403 and sem.json()["codigo"] == "csrf_invalido"
    errado = client.post(
        "/api/v1/buscas-salvas",
        json={"nome": "x", "modulo": "emendas"},
        headers={"X-CSRF-Token": "0" * 64},
    )
    assert errado.status_code == 403
    ok = client.post(
        "/api/v1/buscas-salvas",
        json={"nome": "x", "modulo": "emendas"},
        headers={"X-CSRF-Token": token},
    )
    assert ok.status_code == 201


def test_origem_cruzada_e_bloqueada(cenario: Cenario) -> None:
    client = cenario.client()
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": cenario.admin_a.email, "senha": SENHA},
        headers={"Origin": "https://atacante.example"},
    )
    assert resp.status_code == 403 and resp.json()["codigo"] == "origem_invalida"
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": cenario.admin_a.email, "senha": SENHA},
        headers={"Sec-Fetch-Site": "cross-site"},
    )
    assert resp.status_code == 403


def test_logout_revoga_e_cookie_antigo_nao_funciona(cenario: Cenario) -> None:
    client = cenario.client()
    entrar(client, cenario.admin_a.email)
    cookie = client.cookies.get(COOKIE_NAME)
    assert client.post("/api/v1/auth/logout").status_code == 204
    outro = cenario.client()
    outro.cookies.set(COOKIE_NAME, cookie, domain="testserver")
    assert outro.get("/api/v1/sessao").status_code == 401


def test_sessao_expirada_por_inatividade(cenario: Cenario) -> None:
    client = cenario.client()
    entrar(client, cenario.admin_a.email)
    with cenario.admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE core.sessions SET idle_expires_at = now() - interval '1 second'"
                " WHERE user_id = :u"
            ),
            {"u": cenario.admin_a.id},
        )
    resp = client.get("/api/v1/sessao")
    assert resp.status_code == 401 and resp.json()["codigo"] == "sessao_invalida"


# ------------------------------------------------------------------ isolamento A/B


def test_tenant_b_nao_acessa_busca_de_a_por_id(cenario: Cenario) -> None:
    a, b = cenario.client(), cenario.client()
    entrar(a, cenario.admin_a.email)
    entrar(b, cenario.admin_b.email)
    criada = a.post(
        "/api/v1/buscas-salvas",
        json={"nome": "Emendas 2025", "modulo": "emendas", "filtros": {"ano": 2025}},
    )
    assert criada.status_code == 201
    busca_id = criada.json()["id"]
    assert [x["id"] for x in a.get("/api/v1/buscas-salvas").json()] == [busca_id]
    assert b.get("/api/v1/buscas-salvas").json() == []
    assert (
        b.patch(f"/api/v1/buscas-salvas/{busca_id}", json={"nome": "invadido"}).status_code == 404
    )
    assert b.delete(f"/api/v1/buscas-salvas/{busca_id}").status_code == 404
    assert a.get("/api/v1/buscas-salvas").json()[0]["nome"] == "Emendas 2025"


def test_nao_troca_para_organizacao_sem_vinculo(cenario: Cenario) -> None:
    b = cenario.client()
    entrar(b, cenario.admin_b.email)
    resp = b.post("/api/v1/sessao/organizacao", json={"organizacao_id": str(cenario.org_a)})
    assert resp.status_code == 404
    assert b.get("/api/v1/sessao").json()["organizacao_ativa"] == str(cenario.org_b)


def test_pool_com_uma_conexao_nao_vaza_contexto_entre_usuarios(cenario: Cenario) -> None:
    client_a = cenario.client(db_pool_size=1)
    entrar(client_a, cenario.admin_a.email)
    client_a.post("/api/v1/buscas-salvas", json={"nome": "Privada A", "modulo": "emendas"})
    # Mesmo app/engine (pool de 1 conexão), outro usuário em seguida.
    client_b = TestClient(client_a.app, base_url=BASE, client=("10.99.99.99", 50000))
    entrar(client_b, cenario.admin_b.email)
    assert client_b.get("/api/v1/buscas-salvas").json() == []
    membros_b = client_b.get("/api/v1/organizacao/membros").json()
    assert {m["email"] for m in membros_b} == {cenario.admin_b.email}


def test_leitor_nao_convida_nem_le_auditoria(cenario: Cenario) -> None:
    client = cenario.client()
    entrar(client, cenario.leitor_a.email)
    assert (
        client.post(
            "/api/v1/organizacao/convites", json={"email": "novo@teste.gov.br", "papel": "leitor"}
        ).status_code
        == 403
    )
    assert client.get("/api/v1/organizacao/auditoria").status_code == 403
    assert (
        client.post("/api/v1/buscas-salvas", json={"nome": "x", "modulo": "emendas"}).status_code
        == 403
    )


def test_ultimo_admin_nao_pode_ser_rebaixado_pela_api(cenario: Cenario) -> None:
    client = cenario.client()
    entrar(client, cenario.admin_a.email)
    resp = client.patch(
        f"/api/v1/organizacao/membros/{cenario.admin_a.id}", json={"papel": "leitor"}
    )
    assert resp.status_code == 409 and resp.json()["codigo"] == "ultimo_admin"


def test_admin_de_a_nao_altera_membro_de_b(cenario: Cenario) -> None:
    client = cenario.client()
    entrar(client, cenario.admin_a.email)
    resp = client.patch(
        f"/api/v1/organizacao/membros/{cenario.admin_b.id}", json={"status": "suspenso"}
    )
    assert resp.status_code == 404


# ------------------------------------------------------------------ convites


def test_convite_cria_conta_com_papel_convidado_e_nao_reutiliza(cenario: Cenario) -> None:
    admin = cenario.client()
    entrar(admin, cenario.admin_a.email)
    email = f"novo.{secrets.token_hex(3)}@teste.gov.br"
    resp = admin.post("/api/v1/organizacao/convites", json={"email": email, "papel": "analista"})
    assert resp.status_code == 201
    token = token_do_email(cenario.mailer)
    assert token not in resp.text, "token nunca volta na resposta da API"

    anon = cenario.client()
    aceite = anon.post(
        "/api/v1/convites/aceitar", json={"token": token, "nome": "Pessoa Nova", "senha": SENHA}
    )
    assert aceite.status_code == 200 and aceite.json()["conta_criada"] is True
    sessao = entrar(cenario.client(), email)
    assert sessao["papel"] == "analista"
    repetido = anon.post(
        "/api/v1/convites/aceitar", json={"token": token, "nome": "Outra", "senha": SENHA}
    )
    assert repetido.status_code == 400


def test_convite_para_conta_existente_exige_login_do_dono(cenario: Cenario) -> None:
    admin_b = cenario.client()
    entrar(admin_b, cenario.admin_b.email)
    resp = admin_b.post(
        "/api/v1/organizacao/convites", json={"email": cenario.leitor_a.email, "papel": "leitor"}
    )
    assert resp.status_code == 201
    token = token_do_email(cenario.mailer)
    anon = cenario.client()
    assert anon.post("/api/v1/convites/aceitar", json={"token": token}).status_code == 409
    leitor = cenario.client()
    entrar(leitor, cenario.leitor_a.email)
    ok = leitor.post("/api/v1/convites/aceitar", json={"token": token})
    assert ok.status_code == 200 and ok.json()["conta_criada"] is False


def test_convite_expirado_e_recusado(cenario: Cenario) -> None:
    admin = cenario.client()
    entrar(admin, cenario.admin_a.email)
    email = f"exp.{secrets.token_hex(3)}@teste.gov.br"
    admin.post("/api/v1/organizacao/convites", json={"email": email, "papel": "leitor"})
    token = token_do_email(cenario.mailer)
    with cenario.admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE core.invitations SET expires_at = now() - interval '1 second'"
                " WHERE email_normalized = :e"
            ),
            {"e": email},
        )
    resp = cenario.client().post(
        "/api/v1/convites/aceitar", json={"token": token, "nome": "X Y", "senha": SENHA}
    )
    assert resp.status_code == 400


# ------------------------------------------------------------------ senha


def test_recuperacao_redefine_senha_e_revoga_sessoes(cenario: Cenario) -> None:
    logado = cenario.client()
    entrar(logado, cenario.leitor_a.email)
    anon = cenario.client()
    resp = anon.post("/api/v1/auth/recuperacao", json={"email": cenario.leitor_a.email})
    assert resp.status_code == 202
    token = token_do_email(cenario.mailer)
    nova = "nova frase de acesso segura"
    assert (
        anon.post("/api/v1/auth/redefinicao", json={"token": token, "nova_senha": nova}).status_code
        == 204
    )
    assert logado.get("/api/v1/sessao").status_code == 401, "sessões antigas revogadas"
    entrar(cenario.client(), cenario.leitor_a.email, nova)
    assert (
        anon.post(
            "/api/v1/auth/redefinicao", json={"token": token, "nova_senha": "mais uma frase longa"}
        ).status_code
        == 400
    )


def test_recuperacao_de_email_inexistente_responde_igual_sem_enviar(cenario: Cenario) -> None:
    antes = len(cenario.mailer.sent)
    resp = cenario.client().post(
        "/api/v1/auth/recuperacao", json={"email": "inexistente@teste.gov.br"}
    )
    assert resp.status_code == 202
    assert len(cenario.mailer.sent) == antes


# ------------------------------------------------------------------ MFA


def _codigo(segredo_b32: str, offset_steps: int = 0) -> str:
    secret = base64.b32decode(segredo_b32 + "=" * (-len(segredo_b32) % 8))
    return TOTP(secret, 6, SHA1(), 30).generate(time.time() + 30 * offset_steps).decode()  # noqa: S303


def test_mfa_ativacao_login_em_duas_etapas_e_anti_replay(cenario: Cenario) -> None:
    client = cenario.client()
    entrar(client, cenario.admin_a.email)
    cfg = client.post("/api/v1/auth/mfa/configurar")
    assert cfg.status_code == 200
    segredo = cfg.json()["segredo"]
    codigo = _codigo(segredo)
    assert (
        client.post("/api/v1/auth/mfa/ativar", json={"codigo": codigo}).json()["usuario"][
            "mfa_ativo"
        ]
        is True
    )
    client.post("/api/v1/auth/logout")

    novo = cenario.client()
    sessao = entrar(novo, cenario.admin_a.email)
    assert sessao["mfa_pendente"] is True
    bloqueado = novo.get("/api/v1/buscas-salvas")
    assert bloqueado.status_code == 403 and bloqueado.json()["codigo"] == "mfa_pendente"
    replay = novo.post("/api/v1/auth/mfa/verificar", json={"codigo": codigo})
    assert replay.status_code == 400, "o mesmo código não pode ser reutilizado"
    ok = novo.post("/api/v1/auth/mfa/verificar", json={"codigo": _codigo(segredo, 1)})
    assert ok.status_code == 200 and ok.json()["mfa_pendente"] is False
    assert novo.get("/api/v1/buscas-salvas").status_code == 200


def test_mfa_obrigatorio_para_admin_em_staging(cenario: Cenario) -> None:
    client = cenario.client(app_env="staging")
    sessao = entrar(client, cenario.admin_b.email)
    assert sessao["mfa_obrigatorio"] is True
    resp = client.get("/api/v1/buscas-salvas")
    assert resp.status_code == 403 and resp.json()["codigo"] == "mfa_obrigatorio"
    assert client.post("/api/v1/auth/mfa/configurar").status_code == 200


# ------------------------------------------------------------------ administração e auditoria


def test_admin_da_plataforma_cria_organizacao_e_convida(cenario: Cenario) -> None:
    comum = cenario.client()
    entrar(comum, cenario.admin_a.email)
    assert comum.get("/api/v1/admin/organizacoes").status_code == 403

    admin = cenario.client()
    entrar(admin, cenario.plataforma.email)
    slug = f"fms-{secrets.token_hex(3)}"
    org = admin.post(
        "/api/v1/admin/organizacoes",
        json={"nome": "Fundo Municipal de Saúde", "tipo": "fundo", "slug": slug},
    )
    assert org.status_code == 201
    conv = admin.post(
        f"/api/v1/admin/organizacoes/{org.json()['id']}/convites",
        json={"email": f"gestor.{slug}@teste.gov.br", "papel": "admin_org"},
    )
    assert conv.status_code == 201
    assert slug in {o["slug"] for o in admin.get("/api/v1/admin/organizacoes").json()}


def test_auditoria_lista_apenas_eventos_da_organizacao_com_paginacao(cenario: Cenario) -> None:
    a = cenario.client()
    entrar(a, cenario.admin_a.email)
    for i in range(3):
        a.post("/api/v1/buscas-salvas", json={"nome": f"b{i}", "modulo": "emendas"})
    a.post(
        "/api/v1/organizacao/convites",
        json={"email": f"aud.{secrets.token_hex(3)}@teste.gov.br", "papel": "leitor"},
    )
    pagina = a.get("/api/v1/organizacao/auditoria", params={"limit": 1}).json()
    assert len(pagina["items"]) == 1 and pagina["next_cursor"]
    seguinte = a.get(
        "/api/v1/organizacao/auditoria", params={"limit": 50, "cursor": pagina["next_cursor"]}
    ).json()
    assert pagina["items"][0]["id"] not in {e["id"] for e in seguinte["items"]}
    with cenario.admin_engine.connect() as c:
        orgs = set(
            c.execute(
                text("SELECT DISTINCT organization_id FROM audit.events WHERE id = ANY(:ids)"),
                {"ids": [uuid.UUID(e["id"]) for e in seguinte["items"] + pagina["items"]]},
            ).scalars()
        )
    assert orgs == {cenario.org_a}


def test_mfa_codigos_de_recuperacao_uso_unico_e_regeneracao(cenario: Cenario) -> None:
    """P11: 10 códigos exibidos uma vez, guardados só como HMAC, uso único, regenerar invalida."""
    client = cenario.client()
    entrar(client, cenario.admin_a.email)
    sem_mfa = client.post("/api/v1/auth/mfa/codigos-recuperacao", json={"senha_atual": SENHA})
    assert sem_mfa.status_code == 409 and sem_mfa.json()["codigo"] == "mfa_inativo"
    segredo = client.post("/api/v1/auth/mfa/configurar").json()["segredo"]
    assert client.post("/api/v1/auth/mfa/ativar", json={"codigo": _codigo(segredo)}).is_success

    errada = client.post(
        "/api/v1/auth/mfa/codigos-recuperacao", json={"senha_atual": "senha errada demais"}
    )
    assert errada.status_code == 400
    gerados = client.post("/api/v1/auth/mfa/codigos-recuperacao", json={"senha_atual": SENHA})
    assert gerados.status_code == 200
    codigos = gerados.json()["codigos"]
    assert len(codigos) == 10 and len(set(codigos)) == 10
    assert all(re.fullmatch(r"[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}", c) for c in codigos)
    assert client.get("/api/v1/auth/mfa/codigos-recuperacao").json()["restantes"] == 10
    with cenario.admin_engine.connect() as c:
        hashes = (
            c.execute(
                text("SELECT code_hash FROM core.mfa_recovery_codes WHERE user_id = :u"),
                {"u": cenario.admin_a.id},
            )
            .scalars()
            .all()
        )
    assert len(hashes) == 10 and all(len(h) == 32 for h in hashes)
    assert not any(cod.replace("-", "").encode() in bytes(h) for h in hashes for cod in codigos)
    client.post("/api/v1/auth/logout")

    novo = cenario.client()
    assert entrar(novo, cenario.admin_a.email)["mfa_pendente"] is True
    digitado = codigos[0].replace("-", "").lower()  # sem hífen e em minúsculas
    ok = novo.post("/api/v1/auth/mfa/recuperar", json={"codigo": digitado})
    assert ok.status_code == 200 and ok.json()["mfa_pendente"] is False
    assert novo.get("/api/v1/auth/mfa/codigos-recuperacao").json()["restantes"] == 9

    outro = cenario.client()
    entrar(outro, cenario.admin_a.email)
    reuso = outro.post("/api/v1/auth/mfa/recuperar", json={"codigo": codigos[0]})
    assert reuso.status_code == 400, "código de recuperação é de uso único"

    novos = novo.post("/api/v1/auth/mfa/codigos-recuperacao", json={"senha_atual": SENHA})
    assert novos.status_code == 200
    antigo = outro.post("/api/v1/auth/mfa/recuperar", json={"codigo": codigos[1]})
    assert antigo.status_code == 400, "regenerar invalida os códigos anteriores"
    valido = outro.post("/api/v1/auth/mfa/recuperar", json={"codigo": novos.json()["codigos"][0]})
    assert valido.status_code == 200

    # O código de um usuário não serve para outro (HMAC inclui o id do usuário).
    leitor = cenario.client()
    entrar(leitor, cenario.leitor_a.email)
    assert leitor.post("/api/v1/auth/mfa/recuperar", json={"codigo": codigos[2]}).status_code == 409
