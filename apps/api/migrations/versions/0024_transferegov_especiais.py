"""Transferegov — transferências especiais (emendas "PIX"): planos de ação, executores e metas

Revision ID: 0024
Revises: 0023
Create Date: 2026-11-24

API pública de dados abertos (PostgREST, sem chave), contrato verificado em 24/11/2026 com o
OpenAPI real (versão 11.2.0) e consultas reais (docs/integrations/transferegov.md):
https://api.transferegov.gestao.gov.br/transferenciasespeciais/
Só colunas necessárias são PEDIDAS à fonte: dados bancários (banco, agência, conta) nunca são
buscados nem guardados. Valores em NUMERIC; ausência = NULL.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0024"
down_revision: str | None = "0023"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        UPDATE public_data.sources
           SET name = 'Transferegov — Transferências especiais',
               docs_url = 'https://docs.api.transferegov.gestao.gov.br/transferenciasespeciais/',
               base_url = 'https://api.transferegov.gestao.gov.br', auth = 'nenhuma',
               status = 'ativo', contract_doc = 'docs/integrations/transferegov.md',
               contract_verified_at = '2026-11-24T00:00:00Z', min_interval_ms = 1000,
               notes = 'Planos de ação, executores e metas das emendas de transferência especial'
         WHERE code = 'transferegov'
        """
    )
    op.execute(
        """
        CREATE TABLE public_data.special_transfer_plans (
            id                 uuid PRIMARY KEY,
            plan_id            bigint NOT NULL UNIQUE,
            plan_code          text CHECK (length(plan_code) <= 40),
            year               integer CHECK (year BETWEEN 1990 AND 2100),
            amendment_code     text CHECK (amendment_code ~ '^[0-9]{8,20}$'),
            parliamentarian    text CHECK (length(parliamentarian) <= 200),
            beneficiary_cnpj   text CHECK (beneficiary_cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
            beneficiary_name   text CHECK (length(beneficiary_name) <= 300),
            uf                 text CHECK (uf ~ '^[A-Z]{2}$'),
            situation          text CHECK (length(situation) <= 100),
            modality           text CHECK (length(modality) <= 100),
            budget_program     text CHECK (length(budget_program) <= 1000),
            impediment_reason  text CHECK (length(impediment_reason) <= 2000),
            costing_amount     numeric(18, 2),
            investment_amount  numeric(18, 2),
            work_plan          jsonb CHECK (work_plan IS NULL OR jsonb_typeof(work_plan) = 'object'),
            executors          jsonb NOT NULL DEFAULT '[]'::jsonb
                               CHECK (jsonb_typeof(executors) = 'array'),
            source_record_id   uuid REFERENCES public_data.source_records (id),
            updated_at         timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute(
        "CREATE INDEX special_transfer_plans_cnpj_idx ON public_data.special_transfer_plans "
        "(beneficiary_cnpj, year DESC)"
    )
    op.execute(
        "CREATE INDEX special_transfer_plans_amendment_idx ON public_data.special_transfer_plans "
        "(amendment_code)"
    )
    op.execute("GRANT SELECT ON public_data.special_transfer_plans TO virtus_runtime")
    op.execute(
        "GRANT SELECT, INSERT, UPDATE ON public_data.special_transfer_plans TO virtus_ingestion"
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS public_data.special_transfer_plans")
    op.execute(
        "UPDATE public_data.sources SET name = 'Transferegov', "
        "docs_url = 'https://www.gov.br/transferegov/pt-br', base_url = NULL, "
        "auth = 'a_confirmar', status = 'nao_verificado', contract_doc = NULL, "
        "contract_verified_at = NULL, notes = 'Instrumentos e transferências por modalidade' "
        "WHERE code = 'transferegov'"
    )
