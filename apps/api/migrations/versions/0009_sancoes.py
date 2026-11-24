"""sanções (CEIS, CNEP, CEPIM) e escopo das execuções de sincronização

Revision ID: 0009
Revises: 0008
Create Date: 2026-11-24

Sanções são vinculadas SOMENTE por documento (CNPJ), nunca por nome (homônimos).
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UPGRADE = [
    "ALTER TABLE ingestion.sync_runs ADD COLUMN scope text CHECK (length(scope) <= 120)",
    "CREATE INDEX sync_runs_scope_idx ON ingestion.sync_runs (dataset, scope, started_at DESC)",
    """
    CREATE TABLE public_data.sanctions (
        id                 uuid PRIMARY KEY,
        source_id          uuid NOT NULL REFERENCES public_data.sources (id),
        registry           text NOT NULL CHECK (registry IN ('CEIS', 'CNEP', 'CEPIM')),
        external_id        text NOT NULL,
        subject_document   text NOT NULL CHECK (subject_document ~ '^[0-9]{14}$'),
        subject_name       text,
        sanction_type      text,
        start_date         date,
        end_date           date,
        publication_date   date,
        sanctioning_body   text,
        body_uf            text,
        legal_basis        text,
        process_number     text,
        fine_amount        numeric(18,2),
        reason             text,
        publication_link   text,
        source_record_id   uuid REFERENCES public_data.source_records (id),
        updated_at         timestamptz NOT NULL DEFAULT now(),
        UNIQUE (source_id, registry, external_id)
    )
    """,
    "CREATE INDEX sanctions_document_idx ON public_data.sanctions (subject_document, registry)",
    "GRANT SELECT ON public_data.sanctions TO virtus_runtime",
    "GRANT SELECT, INSERT, UPDATE ON public_data.sanctions TO virtus_ingestion",
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS public_data.sanctions")
    op.execute("DROP INDEX IF EXISTS ingestion.sync_runs_scope_idx")
    op.execute("ALTER TABLE ingestion.sync_runs DROP COLUMN IF EXISTS scope")
