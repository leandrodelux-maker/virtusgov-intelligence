"""dossiês, documentos versionados, plano de trabalho, elegibilidade, execução e conciliação

Revision ID: 0005
Revises: 0004
Create Date: 2026-11-24

Todas as tabelas são privadas (workspace): organization_id NOT NULL, RLS ENABLE + FORCE, policies
que exigem membership ativo, FKs compostas (organization_id, id) impedindo referência cruzada.
Regras de negócio no banco:
- elegibilidade "confirmado_documentalmente" exige documento de evidência;
- lançamentos manuais/importados ficam separados do dado federal; conciliação é explícita.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

MONEY = "numeric(18,2)"
ORG = "(SELECT core.current_org_id())"
ROLE = "(SELECT core.current_member_role())"
WRITE = f"({ROLE} IN ('admin_org', 'gestor', 'analista', 'controle_interno'))"

TABLES = {
    "dossiers": """
        id                uuid PRIMARY KEY,
        organization_id   uuid NOT NULL REFERENCES core.organizations (id) ON DELETE CASCADE,
        title             text NOT NULL CHECK (length(btrim(title)) BETWEEN 3 AND 200),
        amendment_id      uuid REFERENCES public_data.amendments (id),
        reference_year    integer CHECK (reference_year BETWEEN 1990 AND 2100),
        beneficiary_cnpj  text CHECK (beneficiary_cnpj ~ '^[0-9]{14}$'),
        status            text NOT NULL DEFAULT 'aberto'
                          CHECK (status IN ('aberto', 'em_revisao', 'concluido', 'arquivado')),
        created_by        uuid NOT NULL REFERENCES core.users (id),
        created_at        timestamptz NOT NULL DEFAULT now(),
        updated_at        timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, id)
    """,
    "documents": """
        id                uuid PRIMARY KEY,
        organization_id   uuid NOT NULL,
        dossier_id        uuid NOT NULL,
        kind              text NOT NULL CHECK (kind IN ('proposta', 'plano_trabalho', 'parecer',
                              'portaria', 'cib', 'extrato_bancario', 'comprovante', 'contrato',
                              'relatorio', 'norma', 'outro')),
        title             text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 200),
        current_version   integer NOT NULL DEFAULT 0 CHECK (current_version >= 0),
        retention_until   date,
        created_by        uuid NOT NULL REFERENCES core.users (id),
        created_at        timestamptz NOT NULL DEFAULT now(),
        deleted_at        timestamptz,
        UNIQUE (organization_id, id),
        FOREIGN KEY (organization_id, dossier_id)
            REFERENCES workspace.dossiers (organization_id, id) ON DELETE CASCADE
    """,
    "document_versions": """
        id                uuid PRIMARY KEY,
        organization_id   uuid NOT NULL,
        document_id       uuid NOT NULL,
        version           integer NOT NULL CHECK (version >= 1),
        storage_key       text NOT NULL UNIQUE CHECK (storage_key ~ '^[0-9a-f]{64}$'),
        original_name     text NOT NULL CHECK (length(original_name) BETWEEN 1 AND 200),
        mime_type         text NOT NULL,
        size_bytes        bigint NOT NULL CHECK (size_bytes > 0),
        sha256            bytea NOT NULL CHECK (length(sha256) = 32),
        uploaded_by       uuid NOT NULL REFERENCES core.users (id),
        uploaded_at       timestamptz NOT NULL DEFAULT now(),
        UNIQUE (document_id, version),
        FOREIGN KEY (organization_id, document_id)
            REFERENCES workspace.documents (organization_id, id) ON DELETE CASCADE
    """,
    "plans": """
        id                 uuid PRIMARY KEY,
        organization_id    uuid NOT NULL,
        dossier_id         uuid NOT NULL,
        object             text NOT NULL CHECK (length(btrim(object)) BETWEEN 3 AND 4000),
        strategies         text CHECK (length(strategies) <= 8000),
        validity_start     date,
        validity_end       date,
        approval_status    text NOT NULL DEFAULT 'nao_informado'
                           CHECK (approval_status IN ('nao_informado', 'em_elaboracao',
                                  'submetido', 'aprovado', 'rejeitado')),
        evidence_document_id uuid,
        created_by         uuid NOT NULL REFERENCES core.users (id),
        created_at         timestamptz NOT NULL DEFAULT now(),
        updated_at         timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, id),
        UNIQUE (organization_id, dossier_id),
        CHECK (validity_end IS NULL OR validity_start IS NULL OR validity_end >= validity_start),
        CHECK (approval_status <> 'aprovado' OR evidence_document_id IS NOT NULL),
        FOREIGN KEY (organization_id, dossier_id)
            REFERENCES workspace.dossiers (organization_id, id) ON DELETE CASCADE,
        FOREIGN KEY (organization_id, evidence_document_id)
            REFERENCES workspace.documents (organization_id, id)
    """,
    "plan_goals": """
        id               uuid PRIMARY KEY,
        organization_id  uuid NOT NULL,
        plan_id          uuid NOT NULL,
        description      text NOT NULL CHECK (length(btrim(description)) BETWEEN 3 AND 2000),
        indicator        text CHECK (length(indicator) <= 500),
        target           text CHECK (length(target) <= 200),
        created_at       timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id, plan_id)
            REFERENCES workspace.plans (organization_id, id) ON DELETE CASCADE
    """,
    "plan_expense_items": f"""
        id                 uuid PRIMARY KEY,
        organization_id    uuid NOT NULL,
        plan_id            uuid NOT NULL,
        element_code       text CHECK (element_code ~ '^[0-9]([.][0-9]{{1,2}}){{0,4}}$'),
        description        text NOT NULL CHECK (length(btrim(description)) BETWEEN 3 AND 1000),
        authorized_amount  {MONEY} CHECK (authorized_amount IS NULL OR authorized_amount >= 0),
        created_at         timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (organization_id, plan_id)
            REFERENCES workspace.plans (organization_id, id) ON DELETE CASCADE
    """,
    "eligibility_reviews": """
        id                    uuid PRIMARY KEY,
        organization_id       uuid NOT NULL,
        dossier_id            uuid NOT NULL,
        expense_description   text NOT NULL CHECK (length(btrim(expense_description)) BETWEEN 3 AND 500),
        element_code          text,
        status                text NOT NULL CHECK (status IN ('confirmado_documentalmente',
                                  'condicionado', 'incompativel', 'nao_verificado')),
        justification         text NOT NULL CHECK (length(btrim(justification)) >= 10),
        evidence_document_id  uuid,
        source_reference      text CHECK (length(source_reference) <= 500),
        reviewer_id           uuid NOT NULL REFERENCES core.users (id),
        reviewed_at           timestamptz NOT NULL DEFAULT now(),
        CHECK (status <> 'confirmado_documentalmente' OR evidence_document_id IS NOT NULL),
        FOREIGN KEY (organization_id, dossier_id)
            REFERENCES workspace.dossiers (organization_id, id) ON DELETE CASCADE,
        FOREIGN KEY (organization_id, evidence_document_id)
            REFERENCES workspace.documents (organization_id, id)
    """,
    "execution_entries": f"""
        id               uuid PRIMARY KEY,
        organization_id  uuid NOT NULL,
        dossier_id       uuid NOT NULL,
        entry_date       date NOT NULL,
        description      text NOT NULL CHECK (length(btrim(description)) BETWEEN 3 AND 500),
        kind             text NOT NULL CHECK (kind IN ('credito', 'debito')),
        amount           {MONEY} NOT NULL CHECK (amount > 0),
        origin           text NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual', 'importado')),
        document_id      uuid,
        created_by       uuid NOT NULL REFERENCES core.users (id),
        created_at       timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, id),
        FOREIGN KEY (organization_id, dossier_id)
            REFERENCES workspace.dossiers (organization_id, id) ON DELETE CASCADE,
        FOREIGN KEY (organization_id, document_id)
            REFERENCES workspace.documents (organization_id, id)
    """,
    "reconciliations": """
        id                        uuid PRIMARY KEY,
        organization_id           uuid NOT NULL,
        dossier_id                uuid NOT NULL,
        execution_entry_id        uuid NOT NULL,
        financial_document_code   text CHECK (financial_document_code ~ '^[0-9A-Z]{10,40}$'),
        status                    text NOT NULL CHECK (status IN ('conciliado', 'divergente')),
        note                      text CHECK (length(note) <= 1000),
        reconciled_by             uuid NOT NULL REFERENCES core.users (id),
        reconciled_at             timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, execution_entry_id),
        FOREIGN KEY (organization_id, dossier_id)
            REFERENCES workspace.dossiers (organization_id, id) ON DELETE CASCADE,
        FOREIGN KEY (organization_id, execution_entry_id)
            REFERENCES workspace.execution_entries (organization_id, id) ON DELETE CASCADE
    """,
}

# Tabelas cujo DELETE é permitido a quem escreve (as demais seguem retenção/auditoria).
DELETABLE = {"plan_goals", "plan_expense_items", "reconciliations"}


def upgrade() -> None:
    statements: list[str] = []
    for name, body in TABLES.items():
        statements.append(f"CREATE TABLE workspace.{name} ({body})")
        statements.append(f"CREATE INDEX {name}_org_idx ON workspace.{name} (organization_id)")
        statements += [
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
        if name in DELETABLE:
            statements += [
                f"CREATE POLICY {name}_delete ON workspace.{name} FOR DELETE TO virtus_runtime "
                f"USING (organization_id = {ORG} AND {WRITE})",
                f"GRANT DELETE ON workspace.{name} TO virtus_runtime",
            ]
    statements += [
        "CREATE INDEX document_versions_doc_idx ON workspace.document_versions "
        "(document_id, version DESC)",
        "CREATE INDEX documents_dossier_idx ON workspace.documents (dossier_id, kind)",
        "CREATE INDEX execution_entries_dossier_idx ON workspace.execution_entries "
        "(dossier_id, entry_date)",
        "CREATE INDEX eligibility_dossier_idx ON workspace.eligibility_reviews "
        "(dossier_id, reviewed_at DESC)",
    ]
    for stmt in statements:
        op.execute(stmt)


def downgrade() -> None:
    for name in reversed(list(TABLES)):
        op.execute(f"DROP TABLE IF EXISTS workspace.{name} CASCADE")
