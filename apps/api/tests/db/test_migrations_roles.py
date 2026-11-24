import psycopg
import pytest
from alembic import command
from sqlalchemy import Engine, text
from sqlalchemy.engine import URL
from sqlalchemy.exc import DBAPIError, ProgrammingError

from tests.db.conftest import _engine, alembic_config


def test_downgrade_e_upgrade_em_banco_migrado(migrated: dict[str, URL]) -> None:
    cfg = alembic_config(migrated["migrator"])
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")


def test_atributos_dos_papeis(admin_engine: Engine) -> None:
    with admin_engine.connect() as conn:
        rows = {
            r.rolname: r
            for r in conn.execute(
                text(
                    "SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, "
                    "rolcanlogin FROM pg_roles WHERE rolname LIKE 'virtus_%'"
                )
            )
        }
    for name in ("virtus_runtime", "virtus_ingestion", "virtus_migrator"):
        assert rows[name].rolsuper is False
        assert rows[name].rolbypassrls is False
        assert rows[name].rolcreaterole is False
        assert rows[name].rolcreatedb is False
    assert rows["virtus_owner"].rolcanlogin is False
    assert rows["virtus_backup"].rolsuper is False


def test_runtime_nao_executa_ddl(runtime_engine: Engine) -> None:
    with runtime_engine.connect() as conn, pytest.raises(ProgrammingError) as err:
        conn.execute(text("CREATE TABLE core.invasao (id int)"))
    assert isinstance(err.value.orig, psycopg.errors.InsufficientPrivilege)


def test_runtime_nao_e_dono_de_tabelas(admin_engine: Engine) -> None:
    with admin_engine.connect() as conn:
        owners = set(
            conn.execute(
                text(
                    "SELECT DISTINCT tableowner FROM pg_tables WHERE schemaname IN "
                    "('core','public_data','workspace','ingestion','audit','app_meta')"
                )
            ).scalars()
        )
    assert owners == {"virtus_owner"}


def test_auditoria_e_append_only(runtime_engine: Engine, admin_engine: Engine) -> None:
    with runtime_engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO audit.events (id, action) VALUES "
                "('01900000-0000-7000-8000-000000000001', 'teste.append_only')"
            )
        )
    with runtime_engine.connect() as conn, pytest.raises(ProgrammingError):
        conn.execute(text("DELETE FROM audit.events"))
    # Nem quem tem privilégio total (dono) consegue alterar: trigger rejeita.
    with admin_engine.connect() as conn, pytest.raises(DBAPIError):
        conn.execute(text("UPDATE audit.events SET action = 'adulterado'"))


def test_ingestion_nao_le_dados_privados(migrated: dict[str, URL]) -> None:
    engine = _engine(migrated["ingestion"])
    try:
        with engine.connect() as conn, pytest.raises(ProgrammingError):
            conn.execute(text("CREATE TABLE workspace.x (id int)"))
    finally:
        engine.dispose()
