"""radar de emendas federais: emendas, documentos financeiros e vínculos (CGU)

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-24

Contrato: docs/integrations/cgu.md. Invariantes (DADOS.md): dinheiro em NUMERIC(18,2) com
ausência (NULL) diferente de zero; identificadores como texto; fases (empenho, liquidação,
pagamento) nunca somadas entre si; documento único por código completo (UG + gestão + número),
mesmo quando aparece em várias emendas ou páginas.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

MONEY = "numeric(18,2)"

UPGRADE = [
    f"""
    CREATE TABLE public_data.amendments (
        id                     uuid PRIMARY KEY,
        year                   integer NOT NULL CHECK (year BETWEEN 1990 AND 2100),
        code                   text NOT NULL CHECK (length(code) BETWEEN 1 AND 40),
        number                 text CHECK (length(number) <= 40),
        type                   text,
        author                 text,
        author_name            text,
        spending_locality      text,
        function_name          text,
        subfunction_name       text,
        committed_amount       {MONEY},
        liquidated_amount      {MONEY},
        paid_amount            {MONEY},
        rp_registered_amount   {MONEY},
        rp_cancelled_amount    {MONEY},
        rp_paid_amount         {MONEY},
        source_record_id       uuid REFERENCES public_data.source_records (id),
        updated_at             timestamptz NOT NULL DEFAULT now(),
        UNIQUE (year, code)
    )
    """,
    "CREATE INDEX amendments_author_idx ON public_data.amendments (lower(author_name))",
    "CREATE INDEX amendments_year_idx ON public_data.amendments (year, code)",
    f"""
    CREATE TABLE public_data.financial_documents (
        document_code     text PRIMARY KEY CHECK (document_code ~ '^[0-9A-Z]{{10,40}}$'),
        short_code        text,
        phase             text NOT NULL CHECK (phase IN ('empenho', 'liquidacao', 'pagamento')),
        issue_date        date,
        amount            {MONEY},
        favored_code      text,
        favored_name      text,
        favored_uf        text,
        intermediary      boolean,
        action            text,
        function_name     text,
        subfunction_name  text,
        program           text,
        ug_code           text,
        ug_name           text,
        organ_code        text,
        organ_name        text,
        element           text,
        modality          text,
        process_number    text,
        budget_plan       text,
        author            text,
        observation       text,
        source_record_id  uuid REFERENCES public_data.source_records (id),
        updated_at        timestamptz NOT NULL DEFAULT now()
    )
    """,
    "CREATE INDEX financial_documents_favored_idx ON public_data.financial_documents "
    "(favored_code, issue_date DESC)",
    "CREATE INDEX financial_documents_action_idx ON public_data.financial_documents (action)",
    # Vínculo emenda ↔ documento (relação muitos-para-muitos). Sem FK para o documento:
    # o detalhe (/despesas/documentos/{codigo}) pode ser obtido depois do vínculo.
    """
    CREATE TABLE public_data.amendment_documents (
        amendment_id      uuid NOT NULL REFERENCES public_data.amendments (id) ON DELETE CASCADE,
        document_code     text NOT NULL CHECK (document_code ~ '^[0-9A-Z]{10,40}$'),
        phase             text CHECK (phase IN ('empenho', 'liquidacao', 'pagamento')),
        issue_date        date,
        species           text,
        source_record_id  uuid REFERENCES public_data.source_records (id),
        PRIMARY KEY (amendment_id, document_code)
    )
    """,
    "CREATE INDEX amendment_documents_doc_idx ON public_data.amendment_documents (document_code)",
    # Documentos relacionados (ex.: empenho → liquidação → pagamento), quando a fonte informar.
    """
    CREATE TABLE public_data.document_links (
        parent_code   text NOT NULL,
        child_code    text NOT NULL,
        relation      text NOT NULL CHECK (length(relation) <= 60),
        source_record_id uuid REFERENCES public_data.source_records (id),
        PRIMARY KEY (parent_code, child_code, relation)
    )
    """,
    "GRANT SELECT ON public_data.amendments, public_data.financial_documents, "
    "public_data.amendment_documents, public_data.document_links TO virtus_runtime",
    "GRANT SELECT, INSERT, UPDATE ON public_data.amendments, public_data.financial_documents, "
    "public_data.amendment_documents, public_data.document_links TO virtus_ingestion",
]

DOWNGRADE = [
    "DROP TABLE IF EXISTS public_data.document_links, public_data.amendment_documents, "
    "public_data.financial_documents, public_data.amendments",
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    for stmt in DOWNGRADE:
        op.execute(stmt)
