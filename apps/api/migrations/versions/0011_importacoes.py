"""staging de importação de arquivos oficiais (Goiás, FNS, InvestSUS, SISLOG)

Revision ID: 0011
Revises: 0010
Create Date: 2026-11-24

Arquivos exportados de fontes oficiais SEM API verificada entram por importação autorizada da
organização: lote → mapeamento de colunas → validação → relatório → revisão humana (aprovar ou
rejeitar). Nada é publicado automaticamente. Tabelas privadas com RLS FORCE.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0011"
down_revision: str | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ORG = "(SELECT core.current_org_id())"
ROLE = "(SELECT core.current_member_role())"
WRITE = f"({ROLE} IN ('admin_org', 'gestor', 'analista', 'controle_interno'))"

TABLES = {
    "import_batches": """
        id               uuid PRIMARY KEY,
        organization_id  uuid NOT NULL REFERENCES core.organizations (id) ON DELETE CASCADE,
        source_code      text NOT NULL REFERENCES public_data.sources (code),
        template         text NOT NULL CHECK (template ~ '^[a-z_]{3,60}$'),
        file_name        text NOT NULL,
        file_sha256      bytea NOT NULL CHECK (length(file_sha256) = 32),
        encoding         text NOT NULL,
        delimiter        text NOT NULL,
        columns          jsonb NOT NULL CHECK (jsonb_typeof(columns) = 'array'),
        mapping          jsonb CHECK (mapping IS NULL OR jsonb_typeof(mapping) = 'object'),
        status           text NOT NULL DEFAULT 'recebido' CHECK (status IN ('recebido',
                             'validado', 'com_erros', 'aprovado', 'rejeitado')),
        row_count        integer NOT NULL DEFAULT 0,
        error_count      integer NOT NULL DEFAULT 0,
        duplicate_count  integer NOT NULL DEFAULT 0,
        created_by       uuid NOT NULL REFERENCES core.users (id),
        created_at       timestamptz NOT NULL DEFAULT now(),
        reviewed_by      uuid REFERENCES core.users (id),
        reviewed_at      timestamptz,
        review_note      text CHECK (length(review_note) <= 2000),
        UNIQUE (organization_id, id),
        UNIQUE (organization_id, template, file_sha256),
        CHECK (status <> 'aprovado' OR (error_count = 0 AND reviewed_by IS NOT NULL))
    """,
    "import_rows": """
        id               uuid PRIMARY KEY,
        organization_id  uuid NOT NULL,
        batch_id         uuid NOT NULL,
        row_number       integer NOT NULL CHECK (row_number >= 1),
        raw              jsonb NOT NULL,
        normalized       jsonb,
        natural_key      text,
        errors           jsonb NOT NULL DEFAULT '[]'::jsonb,
        duplicate        boolean NOT NULL DEFAULT false,
        UNIQUE (batch_id, row_number),
        FOREIGN KEY (organization_id, batch_id)
            REFERENCES workspace.import_batches (organization_id, id) ON DELETE CASCADE
    """,
}


def upgrade() -> None:
    statements: list[str] = []
    for name, body in TABLES.items():
        statements += [
            f"CREATE TABLE workspace.{name} ({body})",
            f"ALTER TABLE workspace.{name} ENABLE ROW LEVEL SECURITY",
            f"ALTER TABLE workspace.{name} FORCE ROW LEVEL SECURITY",
            f"CREATE POLICY owner_all ON workspace.{name} TO virtus_owner "
            "USING (true) WITH CHECK (true)",
            f"CREATE POLICY {name}_select ON workspace.{name} FOR SELECT TO virtus_runtime "
            f"USING (organization_id = {ORG} AND {ROLE} IS NOT NULL)",
            f"CREATE POLICY {name}_insert ON workspace.{name} FOR INSERT TO virtus_runtime "
            f"WITH CHECK (organization_id = {ORG} AND {WRITE})",
            f"CREATE POLICY {name}_update ON workspace.{name} FOR UPDATE TO virtus_runtime "
            f"USING (organization_id = {ORG} AND {WRITE}) "
            f"WITH CHECK (organization_id = {ORG} AND {WRITE})",
            f"GRANT SELECT, INSERT, UPDATE ON workspace.{name} TO virtus_runtime",
        ]
    statements += [
        "CREATE POLICY import_rows_delete ON workspace.import_rows FOR DELETE TO virtus_runtime "
        f"USING (organization_id = {ORG} AND {WRITE})",
        "GRANT DELETE ON workspace.import_rows TO virtus_runtime",
        "CREATE INDEX import_rows_key_idx ON workspace.import_rows (organization_id, natural_key)",
        "CREATE INDEX import_batches_org_idx ON workspace.import_batches "
        "(organization_id, created_at DESC)",
    ]
    for stmt in statements:
        op.execute(stmt)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS workspace.import_rows, workspace.import_batches")
