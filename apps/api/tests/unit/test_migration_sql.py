"""Validação estática das migrações SEM servidor: gera o SQL offline do Alembic e o
analisa com o parser oficial do PostgreSQL 17 (libpg_query via pglast).

Isto valida apenas sintaxe; execução real é coberta pelos testes `db`.
"""

import io
from pathlib import Path

from alembic import command
from alembic.config import Config
from pglast import parser

API_DIR = Path(__file__).resolve().parents[2]
ROLES_SQL = API_DIR.parents[1] / "infra" / "postgres" / "roles.sql"


def _offline_sql(direction: str) -> str:
    buffer = io.StringIO()
    cfg = Config(str(API_DIR / "alembic.ini"), output_buffer=buffer)
    if direction == "upgrade":
        command.upgrade(cfg, "head", sql=True)
    else:
        command.downgrade(cfg, "head:base", sql=True)
    return buffer.getvalue()


def test_parser_e_postgresql_17() -> None:
    assert parser.get_postgresql_version()[0] == 17


def test_sql_de_upgrade_e_valido_para_postgresql_17() -> None:
    sql = _offline_sql("upgrade")
    statements = parser.parse_sql(sql)
    assert len(statements) > 20
    assert "CREATE TABLE ingestion.jobs" in sql
    assert 'SET ROLE "virtus_owner"' in sql


def test_sql_de_downgrade_e_valido_para_postgresql_17() -> None:
    parser.parse_sql(_offline_sql("downgrade"))


def test_roles_sql_e_valido_com_variaveis_substituidas() -> None:
    script = ROLES_SQL.read_text(encoding="utf-8")
    for var in ("migrator", "runtime", "ingestion", "backup"):
        script = script.replace(f":'{var}_password'", "'x'")
    script = script.replace(":'dbname'", "'virtus'")
    assert ":'" not in script
    parser.parse_sql(script)
