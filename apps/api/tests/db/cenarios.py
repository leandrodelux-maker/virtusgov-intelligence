"""Cenário compartilhado dos testes de API: duas prefeituras (A e B), admins, leitor e admin
da plataforma, com senhas Argon2id reais e app FastAPI ligado ao PostgreSQL 17 real."""

import base64
import re
import secrets
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.engine import URL

from tests.db.conftest import _engine
from virtusgov.api.app import create_app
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
