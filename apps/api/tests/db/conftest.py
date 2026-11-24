"""Infraestrutura dos testes `db`: PostgreSQL 17 real e descartável.

TEST_DATABASE_URL deve apontar para um servidor descartável com papel administrador
(ex.: postgresql+psycopg://postgres:senha@127.0.0.1:5432/postgres). Cada sessão de testes
cria um banco novo, aplica infra/postgres/roles.sql e as migrações como virtus_migrator.
Sem a variável, os testes são PULADOS — e devem ser reportados como não executados.
"""

import os
import re
import secrets
from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from psycopg import sql
from sqlalchemy import Engine, make_url, text
from sqlalchemy.engine import URL

from virtusgov.db.engine import make_engine

API_DIR = Path(__file__).resolve().parents[2]
REPO_DIR = API_DIR.parents[1]
ROLES_SQL = REPO_DIR / "infra" / "postgres" / "roles.sql"
ENV_TEST_LOCAL = REPO_DIR / ".env.test.local"  # gerado por scripts/postgres-portatil.ps1
ROLE_NAMES = ("migrator", "runtime", "ingestion", "backup")


def _test_database_url() -> str | None:
    if value := os.environ.get("TEST_DATABASE_URL"):
        return value
    if ENV_TEST_LOCAL.exists():
        for line in ENV_TEST_LOCAL.read_text(encoding="utf-8").splitlines():
            key, _, value = line.partition("=")
            if key.strip() == "TEST_DATABASE_URL" and value.strip():
                return value.strip()
    return None


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    for item in items:
        if "tests/db/" in item.nodeid.replace("\\", "/"):
            item.add_marker(pytest.mark.db)


@pytest.fixture(scope="session")
def admin_url() -> URL:
    raw = _test_database_url()
    if not raw:
        pytest.skip("TEST_DATABASE_URL ausente: testes de banco NÃO executados")
    url = make_url(raw)
    if url.host not in {"127.0.0.1", "localhost", "postgres", "db"}:
        pytest.fail("TEST_DATABASE_URL deve apontar para servidor local/descartável")
    return url


def _libpq(url: URL) -> str:
    return url.set(drivername="postgresql").render_as_string(hide_password=False)


def render_roles_sql(conn: psycopg.Connection, values: dict[str, str]) -> str:
    """Substitui variáveis psql (:'nome') por literais seguros, como faz o psql."""
    script = ROLES_SQL.read_text(encoding="utf-8")

    def _sub(match: re.Match[str]) -> str:
        return sql.Literal(values[match.group(1)]).as_string(conn)

    return re.sub(r":'([a-z_]+)'", _sub, script)


@pytest.fixture(scope="session")
def database(admin_url: URL) -> Iterator[dict[str, URL]]:
    db_name = f"virtus_test_{secrets.token_hex(4)}"
    passwords = {role: secrets.token_urlsafe(24) for role in ROLE_NAMES}

    with psycopg.connect(_libpq(admin_url), autocommit=True) as conn:
        conn.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(db_name)))

    db_admin = admin_url.set(database=db_name)
    with psycopg.connect(_libpq(db_admin), autocommit=True) as conn:
        values = {f"{r}_password": p for r, p in passwords.items()} | {"dbname": db_name}
        conn.execute(render_roles_sql(conn, values).encode())

    urls = {
        role: admin_url.set(username=f"virtus_{role}", password=pw, database=db_name)
        for role, pw in passwords.items()
    }
    urls["admin"] = db_admin
    try:
        yield urls
    finally:
        with psycopg.connect(_libpq(admin_url), autocommit=True) as conn:
            conn.execute(
                sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(db_name))
            )


def alembic_config(migrator_url: URL) -> Config:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.attributes["url"] = migrator_url.render_as_string(hide_password=False)
    return cfg


@pytest.fixture(scope="session")
def migrated(database: dict[str, URL]) -> dict[str, URL]:
    command.upgrade(alembic_config(database["migrator"]), "head")
    return database


def _engine(url: URL) -> Engine:
    return make_engine(url.render_as_string(hide_password=False), pool_size=2)


@pytest.fixture
def runtime_engine(migrated: dict[str, URL]) -> Iterator[Engine]:
    engine = _engine(migrated["runtime"])
    yield engine
    engine.dispose()


@pytest.fixture
def ingestion_engine(migrated: dict[str, URL]) -> Iterator[Engine]:
    engine = _engine(migrated["ingestion"])
    yield engine
    engine.dispose()


@pytest.fixture
def admin_engine(migrated: dict[str, URL]) -> Iterator[Engine]:
    engine = _engine(migrated["admin"])
    yield engine
    engine.dispose()


def limpar_dados_publicos(admin_engine: Engine) -> None:
    """Remove dados públicos de testes anteriores respeitando as dependências (FKs)."""
    with admin_engine.begin() as c:
        for stmt in (
            "UPDATE core.organizations SET municipality_code_ibge = NULL",
            "DELETE FROM core.organization_municipalities",
            "DELETE FROM workspace.dossiers",  # dossiês de teste referenciam emendas
            # assinaturas referenciam municípios; eventos referenciam registros brutos
            "DELETE FROM workspace.alert_subscriptions",
            "DELETE FROM public_data.change_events",
            "DELETE FROM public_data.change_watermarks",
            "DELETE FROM public_data.fiscal_observations",
            "DELETE FROM public_data.fiscal_deliveries",
            "DELETE FROM public_data.sanctions",
            "DELETE FROM public_data.procurement_items",
            "DELETE FROM public_data.procurement_notices",
            "DELETE FROM public_data.procurement_modalities",
            "DELETE FROM public_data.agreement_matches",
            "DELETE FROM public_data.agreements",
            "DELETE FROM public_data.document_links",
            "DELETE FROM public_data.amendment_documents",
            "DELETE FROM public_data.special_transfer_plans",
            "DELETE FROM public_data.amendments",
            "DELETE FROM public_data.financial_documents",
            "DELETE FROM public_data.beneficiary_aliases",
            "DELETE FROM public_data.beneficiaries",
            "DELETE FROM public_data.municipalities",
            "DELETE FROM public_data.states",
            "DELETE FROM public_data.source_records",
            "DELETE FROM ingestion.checkpoints",
        ):
            c.execute(text(stmt))


# Cenário A/B compartilhado pelos testes de API (fixture `cenario`).
from tests.db.cenarios import cenario  # noqa: E402, F401
from tests.db.test_api_emendas import com_piloto  # noqa: E402, F401
