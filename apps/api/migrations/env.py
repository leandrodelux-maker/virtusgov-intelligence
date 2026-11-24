"""Ambiente Alembic: conecta como virtus_migrator e cria objetos como virtus_owner."""

import os

from alembic import context
from sqlalchemy import create_engine, pool, text

OWNER_ROLE = os.environ.get("MIGRATION_OWNER_ROLE", "virtus_owner")
VERSION_SCHEMA = "app_meta"
_PRELUDE = (
    f'SET ROLE "{OWNER_ROLE}"',
    "SET lock_timeout = '10s'",
    f"CREATE SCHEMA IF NOT EXISTS {VERSION_SCHEMA}",
)


def _url() -> str:
    url = context.config.attributes.get("url") or os.environ.get("MIGRATION_DATABASE_URL")
    if not url:
        raise RuntimeError("defina MIGRATION_DATABASE_URL (papel virtus_migrator)")
    return str(url)


def run_offline() -> None:
    context.configure(
        url="postgresql+psycopg://",
        literal_binds=True,
        version_table_schema=VERSION_SCHEMA,
        transaction_per_migration=True,
    )
    with context.begin_transaction():
        for stmt in _PRELUDE:
            context.execute(stmt)
        context.run_migrations()


def run_online() -> None:
    engine = create_engine(_url(), poolclass=pool.NullPool)
    with engine.connect() as conn:
        for stmt in _PRELUDE:
            conn.execute(text(stmt))
        conn.commit()
        context.configure(
            connection=conn,
            version_table_schema=VERSION_SCHEMA,
            transaction_per_migration=True,
        )
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()


if context.is_offline_mode():
    run_offline()
else:
    run_online()
