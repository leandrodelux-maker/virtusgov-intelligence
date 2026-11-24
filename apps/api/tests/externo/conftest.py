"""Testes externos reutilizam a infraestrutura de banco dos testes `db`."""

from tests.db.conftest import (  # noqa: F401
    admin_engine,
    admin_url,
    database,
    ingestion_engine,
    migrated,
)
