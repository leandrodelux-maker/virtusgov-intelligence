"""CNPJ alfanumérico (IN RFB 2.229/2024, em vigor desde 27/07/2026)

Revision ID: 0016
Revises: 0015
Create Date: 2026-11-24

As seis restrições que exigiam 14 algarismos passam a aceitar 12 caracteres em [0-9A-Z] seguidos
de 2 dígitos verificadores numéricos (mesmo padrão de `virtusgov.documentos.PADRAO_CNPJ`). O DV é
conferido na aplicação; o banco garante o formato. Dados existentes (só numéricos) continuam
válidos; o downgrade falharia se já houver CNPJ alfanumérico gravado, o que é o comportamento
correto (não descartar dado real silenciosamente).
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0016"
down_revision: str | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NOVO = "^[0-9A-Z]{12}[0-9]{2}$"
ANTIGO = "^[0-9]{14}$"

RESTRICOES = (
    ("core.organizations", "organizations_cnpj_check", "cnpj"),
    ("core.onboarding_requests", "onboarding_requests_cnpj_check", "cnpj"),
    ("public_data.beneficiaries", "beneficiaries_cnpj_check", "cnpj"),
    ("public_data.procurement_notices", "procurement_notices_organ_cnpj_check", "organ_cnpj"),
    ("public_data.sanctions", "sanctions_subject_document_check", "subject_document"),
    ("workspace.dossiers", "dossiers_beneficiary_cnpj_check", "beneficiary_cnpj"),
)


def _trocar(padrao: str) -> None:
    for tabela, nome, coluna in RESTRICOES:
        op.execute(f"ALTER TABLE {tabela} DROP CONSTRAINT {nome}")
        op.execute(f"ALTER TABLE {tabela} ADD CONSTRAINT {nome} CHECK ({coluna} ~ '{padrao}')")


def upgrade() -> None:
    _trocar(NOVO)


def downgrade() -> None:
    _trocar(ANTIGO)
