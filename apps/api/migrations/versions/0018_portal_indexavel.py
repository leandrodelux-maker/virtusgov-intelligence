"""portal público indexável: lista de portais com publicações no ar (P36)

Revision ID: 0018
Revises: 0017
Create Date: 2026-11-24

Decisão do usuário (24/11/2026): o portal público deve aparecer nos buscadores. A função lista só
o que já é público (slug, nome de exibição e data da publicação mais recente) de organizações
ATIVAS com ao menos uma publicação aprovada pelo fluxo de quatro olhos. Nada de tenant além disso.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0018"
down_revision: str | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEFINER = "SECURITY DEFINER SET search_path = pg_catalog, pg_temp"


def upgrade() -> None:
    op.execute(
        f"""
        CREATE FUNCTION core.portais_publicados()
        RETURNS TABLE (slug text, nome text, atualizado_em timestamptz)
        LANGUAGE sql STABLE {DEFINER} AS $$
            SELECT o.slug, coalesce(b.display_name, o.name), max(p.published_at)
              FROM public_data.portal_publications p
              JOIN core.organizations o ON o.id = p.organization_id AND o.status = 'ativa'
              LEFT JOIN core.organization_branding b ON b.organization_id = o.id
             GROUP BY o.slug, coalesce(b.display_name, o.name)
             ORDER BY o.slug
             LIMIT 5000
        $$
        """
    )
    op.execute("REVOKE ALL ON FUNCTION core.portais_publicados() FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION core.portais_publicados() TO virtus_runtime")


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS core.portais_publicados()")
