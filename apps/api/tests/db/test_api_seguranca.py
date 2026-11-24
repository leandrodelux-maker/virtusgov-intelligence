"""Fluxos de autenticação, autorização e isolamento pela API, com PostgreSQL 17 real."""

import base64
import re
import secrets
import time
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass

import pytest
from cryptography.hazmat.primitives.hashes import SHA1
from cryptography.hazmat.primitives.twofactor.totp import TOTP
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.engine import URL

from tests.db.conftest import _engine
from virtusgov.api.app import create_app
from virtusgov.api.context import COOKIE_NAME
from virtusgov.config import Settings
from virtusgov.ids import new_id
from virtusgov.mail import MemoryMailer
from virtusgov.security import passwords

BASE = "https://testserver"
SENHA = "cerrado goiano ao amanhecer"
MFA_KEY = base64.urlsafe_b64encode(b"k" * 32).decode()


@dataclass
class Pessoa:
    id: uuid.UUID
    email: str


@dataclass
class Cenario:
    org_a: uuid.UUID
    org_b: uuid.UUID
    admin_a: Pessoa
    admin_b: Pessoa
    leitor_a: Pessoa
    plataforma: Pessoa
    mailer: MemoryMailer
    client: Callable[..., TestClient]
    admin_engine: Engine


def _settings(runtime_url: URL, **extra: object) -> Settings:
    values: dict[str, object] = {
        "database_url": runtime_url.render_as_string(hide_password=False),
        "app_env": "test",
        "app_base_url": BASE,
        "mfa_encryption_key": MFA_KEY,
        "session_secret": "s" * 40,
    }
    values.update(extra)
    return Settings(**values)  # type: ignore[arg-type]


@pytest.fixture
def cenario(migrated: dict[str, URL], admin_engine: Engine) -> Iterator[Cenario]:
    tag = secrets.token_hex(4)
    org_a, org_b = new_id(), new_id()
    pessoas = {
        nome: Pessoa(new_id(), f"{nome}.{tag}@teste.gov.br")
        for nome in ("admin_a", "admin_b", "leitor_a", "plataforma")
    }
    h = passwords.hash_password(SENHA)
    with admin_engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO core.organizations (id, name, type, slug) VALUES "
                "(:a, 'Prefeitura A', 'prefeitura', :sa), (:b, 'Prefeitura B', 'prefeitura', :sb)"
            ),
            {"a": org_a, "b": org_b, "sa": f"a-{tag}", "sb": f"b-{tag}"},
        )
        for nome, p in pessoas.items():
            c.execute(
                text(
                    "INSERT INTO core.users (id, email_normalized, display_name, password_hash,"
                    " is_platform_admin) VALUES (:i, :e, :n, :h, :adm)"
                ),
                {
                    "i": p.id,
                    "e": p.email,
                    "n": nome.replace("_", " ").title(),
                    "h": h,
                    "adm": nome == "plataforma",
                },
            )
        c.execute(
            text(
                "INSERT INTO core.memberships (organization_id, user_id, role) VALUES "
                "(:a, :aa, 'admin_org'), (:b, :ab, 'admin_org'), (:a, :la, 'leitor')"
            ),
            {
                "a": org_a,
                "b": org_b,
                "aa": pessoas["admin_a"].id,
                "ab": pessoas["admin_b"].id,
                "la": pessoas["leitor_a"].id,
            },
        )

    mailer = MemoryMailer()
    engines: list[Engine] = []

    def make_client(**settings_extra: object) -> TestClient:
        engine = _engine(migrated["runtime"])
        engines.append(engine)
        app = create_app(
            _settings(migrated["runtime"], **settings_extra), engine=engine, mailer=mailer
        )
        ip = f"10.{secrets.randbelow(250)}.{secrets.randbelow(250)}.{secrets.randbelow(250)}"
        return TestClient(app, base_url=BASE, client=(ip, 50000))

    yield Cenario(
        org_a,
        org_b,
        pessoas["admin_a"],
        pessoas["admin_b"],
        pessoas["leitor_a"],
        pessoas["plataforma"],
        mailer,
        make_client,
        admin_engine,
    )
    for engine in engines:
        engine.dispose()


def entrar(client: TestClient, email: str, senha: str = SENHA) -> dict:
    resp = client.post("/api/v1/auth/login", json={"email": email, "senha": senha})
    assert resp.status_code == 200, resp.text
    client.headers["X-CSRF-Token"] = resp.json()["csrf_token"]
    return resp.json()


def token_do_email(mailer: MemoryMailer) -> str:
    match = re.search(r"#token=([A-Za-z0-9_\-]+)", mailer.sent[-1].body)
    assert match, mailer.sent[-1].body
    return match.group(1)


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
