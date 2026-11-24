"""busca textual insensível a acento (P24)

Revision ID: 0020
Revises: 0019
Create Date: 2026-11-24

`unaccent` é extensão confiável (trusted) do PostgreSQL: o dono (CREATE no banco, ver
infra/postgres/roles.sql) a cria sem superusuário, num schema próprio (`extensions`). A
configuração `public_data.portugues_sem_acento` = português + unaccent antes do stemmer, aplicada
igualmente ao índice (coluna gerada) e à consulta: "combustivel" encontra "combustível".
`ALTER COLUMN ... SET EXPRESSION` (PostgreSQL 17) recalcula a coluna gerada existente.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0020"
down_revision: str | None = "0019"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CONFIG = "public_data.portugues_sem_acento"


def upgrade() -> None:
    for stmt in (
        "CREATE SCHEMA IF NOT EXISTS extensions",
        "CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions",
        "GRANT USAGE ON SCHEMA extensions TO virtus_runtime, virtus_ingestion",
        f"CREATE TEXT SEARCH CONFIGURATION {CONFIG} (COPY = pg_catalog.portuguese)",
        f"ALTER TEXT SEARCH CONFIGURATION {CONFIG} "
        "ALTER MAPPING FOR hword, hword_part, word WITH extensions.unaccent, portuguese_stem",
        "ALTER TABLE workspace.document_passages ALTER COLUMN tsv SET EXPRESSION AS "
        f"(to_tsvector('{CONFIG}'::regconfig, content))",
    ):
        op.execute(stmt)


def downgrade() -> None:
    for stmt in (
        "ALTER TABLE workspace.document_passages ALTER COLUMN tsv SET EXPRESSION AS "
        "(to_tsvector('portuguese'::regconfig, content))",
        f"DROP TEXT SEARCH CONFIGURATION IF EXISTS {CONFIG}",
        "DROP EXTENSION IF EXISTS unaccent",
        "DROP SCHEMA IF EXISTS extensions",
    ):
        op.execute(stmt)
