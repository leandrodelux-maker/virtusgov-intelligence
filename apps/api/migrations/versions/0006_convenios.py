"""convênios e instrumentos de transferência (CGU /convenios)

Revision ID: 0006
Revises: 0005
Create Date: 2026-11-24

Identidade por (fonte, id externo): registros de fontes diferentes NUNCA são fundidos; uma
correspondência entre fontes só pode existir como vínculo explícito (agreement_matches).
Valores: liberado pela União ≠ execução local; contrapartida separada.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

MONEY = "numeric(18,2)"

UPGRADE = [
    f"""
    CREATE TABLE public_data.agreements (
        id                    uuid PRIMARY KEY,
        source_id             uuid NOT NULL REFERENCES public_data.sources (id),
        external_id           text NOT NULL CHECK (length(external_id) BETWEEN 1 AND 60),
        number                text,
        original_number       text,
        object                text,
        situation             text,
        instrument_type       text,
        grantee_document      text,
        grantee_name          text,
        grantee_type          text,
        municipality_code     text REFERENCES public_data.municipalities (code_ibge),
        state_acronym         text CHECK (state_acronym ~ '^[A-Z]{{2}}$'),
        organ_code            text,
        organ_name            text,
        ug_code               text,
        ug_name               text,
        function_name         text,
        subfunction_name      text,
        process_number        text,
        reference_date        date,
        publication_date      date,
        validity_start        date,
        validity_end          date,
        last_release_date     date,
        conclusion_date       date,
        total_amount          {MONEY},
        released_amount       {MONEY},
        counterpart_amount    {MONEY},
        last_release_amount   {MONEY},
        source_record_id      uuid REFERENCES public_data.source_records (id),
        updated_at            timestamptz NOT NULL DEFAULT now(),
        UNIQUE (source_id, external_id)
        -- Sem CHECK de coerência de datas: dado oficial inconsistente é preservado e sinalizado
        -- na API (datas_inconsistentes), nunca descartado.
    )
    """,
    "CREATE INDEX agreements_municipality_idx ON public_data.agreements "
    "(municipality_code, validity_end DESC)",
    "CREATE INDEX agreements_grantee_idx ON public_data.agreements (grantee_document)",
    # Vínculo EXPLÍCITO entre registros de fontes diferentes (sem fusão automática).
    """
    CREATE TABLE public_data.agreement_matches (
        agreement_id         uuid NOT NULL REFERENCES public_data.agreements (id) ON DELETE CASCADE,
        matched_agreement_id uuid NOT NULL REFERENCES public_data.agreements (id) ON DELETE CASCADE,
        criterion            text NOT NULL CHECK (length(criterion) <= 200),
        confirmed_at         timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (agreement_id, matched_agreement_id),
        CHECK (agreement_id <> matched_agreement_id)
    )
    """,
    "GRANT SELECT ON public_data.agreements, public_data.agreement_matches TO virtus_runtime",
    "GRANT SELECT, INSERT, UPDATE ON public_data.agreements, public_data.agreement_matches "
    "TO virtus_ingestion",
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS public_data.agreement_matches, public_data.agreements")
