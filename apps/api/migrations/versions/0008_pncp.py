"""PNCP: modalidades (tabela de domínio da fonte), contratações e itens

Revision ID: 0008
Revises: 0007
Create Date: 2026-11-24

Contrato: docs/integrations/pncp.md (OpenAPI oficial + chamadas reais em 24/11/2026).
Preço unitário e quantidade com 4 casas (frações de centavo/unidade são comuns em itens);
totais em NUMERIC(18,2). Itens com orçamento sigiloso não têm valor exposto.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UPGRADE = [
    """
    CREATE TABLE public_data.procurement_modalities (
        id          integer PRIMARY KEY,
        name        text NOT NULL,
        description text,
        active      boolean NOT NULL,
        source_record_id uuid REFERENCES public_data.source_records (id),
        updated_at  timestamptz NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE public_data.procurement_notices (
        control_number      text PRIMARY KEY CHECK (length(control_number) BETWEEN 10 AND 60),
        year                integer NOT NULL,
        sequential          integer NOT NULL,
        number              text,
        process             text,
        organ_cnpj          text NOT NULL CHECK (organ_cnpj ~ '^[0-9]{14}$'),
        organ_name          text,
        unit_code           text,
        unit_name           text,
        municipality_code   text REFERENCES public_data.municipalities (code_ibge),
        state_acronym       text,
        modality_id         integer REFERENCES public_data.procurement_modalities (id),
        dispute_mode        text,
        situation           text,
        object              text,
        legal_basis         text,
        estimated_total     numeric(18,2),
        homologated_total   numeric(18,2),
        has_amendment       boolean,
        published_at        timestamptz,
        source_updated_at   timestamptz,
        source_record_id    uuid REFERENCES public_data.source_records (id),
        updated_at          timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organ_cnpj, year, sequential)
    )
    """,
    "CREATE INDEX procurement_notices_mun_idx ON public_data.procurement_notices "
    "(municipality_code, published_at DESC)",
    """
    CREATE TABLE public_data.procurement_items (
        control_number      text NOT NULL REFERENCES public_data.procurement_notices
                                (control_number) ON DELETE CASCADE,
        item_number         integer NOT NULL CHECK (item_number >= 1),
        description         text NOT NULL,
        description_normalized text NOT NULL,
        material_or_service text,
        unit                text,
        unit_normalized     text,
        quantity            numeric(20,4),
        unit_price          numeric(20,4),
        total_price         numeric(18,2),
        confidential        boolean NOT NULL DEFAULT false,
        category            text,
        ncm_code            text,
        situation           text,
        source_record_id    uuid REFERENCES public_data.source_records (id),
        updated_at          timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (control_number, item_number),
        CHECK (NOT confidential OR unit_price IS NULL)
    )
    """,
    "CREATE INDEX procurement_items_desc_idx ON public_data.procurement_items "
    "(unit_normalized, description_normalized)",
    # Fonte PNCP: contrato validado (OpenAPI + chamadas reais em 24/11/2026).
    """
    UPDATE public_data.sources
       SET base_url = 'https://pncp.gov.br/api', auth = 'nenhuma', status = 'ativo',
           contract_doc = 'docs/integrations/pncp.md',
           contract_verified_at = '2026-11-24T06:30:00Z', updated_at = now(),
           notes = 'Contratações e itens; contrato validado no OpenAPI e por chamada real'
     WHERE code = 'pncp.consulta'
    """,
    "GRANT SELECT ON public_data.procurement_modalities, public_data.procurement_notices, "
    "public_data.procurement_items TO virtus_runtime",
    "GRANT SELECT, INSERT, UPDATE ON public_data.procurement_modalities, "
    "public_data.procurement_notices, public_data.procurement_items TO virtus_ingestion",
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    op.execute(
        "UPDATE public_data.sources SET base_url = NULL, auth = 'a_confirmar', "
        "status = 'nao_verificado', contract_doc = NULL, contract_verified_at = NULL "
        "WHERE code = 'pncp.consulta'"
    )
    op.execute(
        "DROP TABLE IF EXISTS public_data.procurement_items, public_data.procurement_notices, "
        "public_data.procurement_modalities"
    )
