"""detecção incremental de eventos de alerta (P21)

Revision ID: 0021
Revises: 0020
Create Date: 2026-11-24

Antes, cada ciclo (10 min) varria as tabelas inteiras. Agora cada tipo de evento guarda até onde
já processou (`public_data.change_watermarks`) e o ciclo seguinte só olha registros brutos
buscados depois disso, com 1 hora de sobreposição (inserção idempotente: a sobreposição não
duplica). Uma fonte que passa a ter contrato verificado depois da marca é relida inteira (seus
registros antigos passam a valer). Prazos de vigência continuam calculados por data (dependem do
dia, não de registro novo). Índices novos sustentam a leitura incremental em volume nacional.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0021"
down_revision: str | None = "0020"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

INDICES = {
    "source_records_fetched_idx": "public_data.source_records (fetched_at)",
    "amendment_documents_record_idx": "public_data.amendment_documents (source_record_id)",
    "sanctions_record_idx": "public_data.sanctions (source_record_id)",
    "agreements_record_idx": "public_data.agreements (source_record_id)",
    "procurement_notices_record_idx": "public_data.procurement_notices (source_record_id)",
}


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE public_data.change_watermarks (
            event_type       text PRIMARY KEY CHECK (event_type ~ '^[a-z]+\\.[a-z]+$'),
            processed_until  timestamptz NOT NULL,
            updated_at       timestamptz NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("GRANT SELECT, INSERT, UPDATE ON public_data.change_watermarks TO virtus_ingestion")
    op.execute("GRANT SELECT ON public_data.change_watermarks TO virtus_runtime")
    for nome, alvo in INDICES.items():
        op.execute(f"CREATE INDEX IF NOT EXISTS {nome} ON {alvo}")
    op.execute(
        "CREATE INDEX IF NOT EXISTS agreements_vigencia_aberta_idx ON public_data.agreements "
        "(validity_end) WHERE conclusion_date IS NULL"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS public_data.agreements_vigencia_aberta_idx")
    for nome in INDICES:
        op.execute(f"DROP INDEX IF EXISTS public_data.{nome}")
    op.execute("DROP TABLE IF EXISTS public_data.change_watermarks")
