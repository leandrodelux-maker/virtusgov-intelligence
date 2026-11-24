"""corrige a data de verificação do contrato IBGE (semeada como meia-noite UTC)

Revision ID: 0007
Revises: 0006
Create Date: 2026-11-24

A verificação real ocorreu em 24/11/2026 por volta de 01h15 (Brasília) = 04h15 UTC. O valor
semeado (2026-11-24T00:00:00Z) aparecia como 23/11/2026 21:00 no fuso de Brasília.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "UPDATE public_data.sources SET contract_verified_at = '2026-11-24T04:15:00Z', "
        "updated_at = now() WHERE code = 'ibge.localidades' "
        "AND contract_verified_at = '2026-11-24T00:00:00Z'"
    )


def downgrade() -> None:
    op.execute(
        "UPDATE public_data.sources SET contract_verified_at = '2026-11-24T00:00:00Z' "
        "WHERE code = 'ibge.localidades' AND contract_verified_at = '2026-11-24T04:15:00Z'"
    )
