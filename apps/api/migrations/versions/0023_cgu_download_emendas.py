"""CGU — download oficial de emendas parlamentares (dados abertos, sem chave)

Revision ID: 0023
Revises: 0022
Create Date: 2026-11-24

Fonte `cgu.download`: arquivo único oficial do Portal da Transparência
(https://portaldatransparencia.gov.br/download-de-dados/emendas-parlamentares/UNICO →
dadosabertos-download.cgu.gov.br, ZIP com CSVs `;` em cp1252). Contrato verificado em
24/11/2026 com o arquivo real (docs/integrations/cgu-download.md). Não exige a chave da API CGU.

`public_data.amendment_recipients`: valor recebido por favorecido e mês (CSV
`EmendasParlamentares_PorFavorecido`). Só PESSOA JURÍDICA é guardada; linhas de pessoa física
são descartadas na leitura (minimização, LGPD).
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0023"
down_revision: str | None = "0022"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # A fonte já existe no catálogo (0003) como "não verificada"; agora o contrato foi
    # verificado com o arquivo real.
    op.execute(
        """
        UPDATE public_data.sources
           SET base_url = 'https://portaldatransparencia.gov.br', status = 'ativo',
               contract_doc = 'docs/integrations/cgu-download.md',
               contract_verified_at = '2026-11-24T00:00:00Z', min_interval_ms = 1000,
               notes = 'Emendas parlamentares: arquivo único oficial (ZIP/CSV) dos dados '
                       'abertos; não usa a chave da API'
         WHERE code = 'cgu.download'
        """
    )
    op.execute(
        """
        CREATE TABLE public_data.amendment_recipients (
            id                uuid PRIMARY KEY,
            amendment_id      uuid NOT NULL REFERENCES public_data.amendments (id)
                              ON DELETE CASCADE,
            year_month        integer NOT NULL CHECK (year_month BETWEEN 199001 AND 210012
                                                      AND year_month % 100 BETWEEN 1 AND 12),
            favored_cnpj      text NOT NULL CHECK (favored_cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
            favored_name      text CHECK (length(favored_name) <= 300),
            legal_nature      text CHECK (length(legal_nature) <= 200),
            uf                text CHECK (uf ~ '^[A-Z]{2}$'),
            municipality_name text CHECK (length(municipality_name) <= 200),
            amount            numeric(18, 2),
            source_record_id  uuid REFERENCES public_data.source_records (id),
            updated_at        timestamptz NOT NULL DEFAULT now(),
            UNIQUE (amendment_id, year_month, favored_cnpj)
        )
        """
    )
    op.execute(
        "CREATE INDEX amendment_recipients_cnpj_idx ON public_data.amendment_recipients "
        "(favored_cnpj, year_month DESC)"
    )
    op.execute("GRANT SELECT ON public_data.amendment_recipients TO virtus_runtime")
    op.execute(
        "GRANT SELECT, INSERT, UPDATE ON public_data.amendment_recipients TO virtus_ingestion"
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS public_data.amendment_recipients")
    # Registros brutos já coletados ficam (não apagar dado real); a fonte volta ao estado
    # anterior (não verificada).
    op.execute(
        "UPDATE public_data.sources SET status = 'nao_verificado', base_url = NULL, "
        "contract_doc = NULL, contract_verified_at = NULL, min_interval_ms = 2000, "
        "notes = 'Arquivos históricos (CSV)' WHERE code = 'cgu.download'"
    )
