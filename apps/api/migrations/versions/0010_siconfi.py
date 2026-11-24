"""SICONFI: observações fiscais (RREO/RGF/DCA) e extrato de entregas

Revision ID: 0010
Revises: 0009
Create Date: 2026-11-24

Contrato: docs/integrations/siconfi.md. Cada linha guarda unidade explícita (BRL ou percentual)
e a população informada pelo SICONFI para o exercício (denominador per capita com ano explícito).
Republicação: o registro bruto ganha nova versão e a observação corrente é atualizada.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UPGRADE = [
    """
    CREATE TABLE public_data.fiscal_observations (
        id                 uuid PRIMARY KEY,
        source_id          uuid NOT NULL REFERENCES public_data.sources (id),
        dataset            text NOT NULL CHECK (dataset IN ('rreo', 'rgf', 'dca')),
        municipality_code  text NOT NULL REFERENCES public_data.municipalities (code_ibge),
        exercise           integer NOT NULL CHECK (exercise BETWEEN 2000 AND 2100),
        period             integer NOT NULL CHECK (period BETWEEN 1 AND 12),
        periodicity        text,
        statement_type     text,
        institution        text,
        annex              text NOT NULL,
        label              text NOT NULL DEFAULT '',
        column_name        text NOT NULL,
        account_code       text NOT NULL,
        account_name       text NOT NULL DEFAULT '',
        unit               text NOT NULL CHECK (unit IN ('BRL', 'percentual')),
        value              numeric(24,4),
        population         integer CHECK (population IS NULL OR population > 0),
        source_record_id   uuid REFERENCES public_data.source_records (id),
        updated_at         timestamptz NOT NULL DEFAULT now(),
        -- cod_conta se repete com descrições diferentes (ex.: RREO Anexo 02 por função):
        -- a descrição da conta integra a identidade da linha.
        UNIQUE (source_id, dataset, municipality_code, exercise, period, annex, label,
                column_name, account_code, account_name)
    )
    """,
    "CREATE INDEX fiscal_obs_lookup_idx ON public_data.fiscal_observations "
    "(municipality_code, dataset, exercise, period, annex)",
    """
    CREATE TABLE public_data.fiscal_deliveries (
        source_id          uuid NOT NULL REFERENCES public_data.sources (id),
        municipality_code  text NOT NULL REFERENCES public_data.municipalities (code_ibge),
        exercise           integer NOT NULL,
        deliverable        text NOT NULL,
        period             integer NOT NULL,
        periodicity        text,
        institution        text NOT NULL DEFAULT '',
        status             text,
        status_at          timestamptz,
        submission_format  text,
        updated_at         timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (source_id, municipality_code, exercise, deliverable, period, institution)
    )
    """,
    """
    UPDATE public_data.sources
       SET base_url = 'https://apidatalake.tesouro.gov.br/ords/cdwhprd/siconfi/tt',
           auth = 'nenhuma', status = 'ativo', contract_doc = 'docs/integrations/siconfi.md',
           contract_verified_at = '2026-11-24T07:30:00Z', updated_at = now(),
           notes = 'RREO, RGF, DCA e extrato de entregas; validado por chamada real'
     WHERE code = 'siconfi'
    """,
    "GRANT SELECT ON public_data.fiscal_observations, public_data.fiscal_deliveries "
    "TO virtus_runtime",
    "GRANT SELECT, INSERT, UPDATE ON public_data.fiscal_observations, "
    "public_data.fiscal_deliveries TO virtus_ingestion",
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    op.execute(
        "UPDATE public_data.sources SET base_url = NULL, auth = 'a_confirmar', "
        "status = 'nao_verificado', contract_doc = NULL, contract_verified_at = NULL "
        "WHERE code = 'siconfi'"
    )
    op.execute(
        "DROP TABLE IF EXISTS public_data.fiscal_deliveries, public_data.fiscal_observations"
    )
