"""assistente IA documental: política por organização, trechos indexados (busca textual) e
registro de perguntas com custo e revisão humana

Revision ID: 0013
Revises: 0012
Create Date: 2026-11-24

- `workspace.ai_settings`: a IA só funciona com política institucional aceita por admin da
  organização e orçamento mensal (USD, NUMERIC). Padrão: desligada, orçamento zero.
- `workspace.document_passages`: texto extraído das versões de documentos do dossiê, por página,
  com `tsvector` em português (GIN). Conteúdo de documento é DADO NÃO CONFIÁVEL: trechos com
  padrões de instrução ao assistente ficam marcados (`suspicious`).
- `workspace.document_indexing`: situação da extração por versão (lacunas visíveis: sem texto,
  formato não suportado, falha).
- `workspace.ai_requests`: pergunta, resposta validada, tokens, custo e revisão humana.
Todas com RLS FORCE. O gasto do mês é somado por função SECURITY DEFINER restrita à organização
do contexto (usuários comuns só veem as próprias perguntas).
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEFINER = "SECURITY DEFINER SET search_path = pg_catalog, pg_temp"
ME = "(SELECT core.current_user_id())"
ORG = "(SELECT core.current_org_id())"
ROLE = "(SELECT core.current_member_role())"
WRITE = f"({ROLE} IN ('admin_org', 'gestor', 'analista', 'controle_interno'))"

UPGRADE = [
    """
    CREATE TABLE workspace.ai_settings (
        organization_id     uuid PRIMARY KEY REFERENCES core.organizations (id) ON DELETE CASCADE,
        enabled             boolean NOT NULL DEFAULT false,
        policy_version      text CHECK (policy_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
        accepted_by         uuid REFERENCES core.users (id),
        accepted_at         timestamptz,
        monthly_budget_usd  numeric(12,2) NOT NULL DEFAULT 0
                            CHECK (monthly_budget_usd BETWEEN 0 AND 100000),
        updated_at          timestamptz NOT NULL DEFAULT now(),
        CHECK (NOT enabled OR (policy_version IS NOT NULL AND accepted_by IS NOT NULL
                               AND accepted_at IS NOT NULL))
    )
    """,
    """
    CREATE TABLE workspace.document_indexing (
        organization_id  uuid NOT NULL,
        document_id      uuid NOT NULL,
        version          integer NOT NULL,
        status           text NOT NULL CHECK (status IN ('indexado', 'sem_texto',
                             'nao_suportado', 'falhou')),
        pages            integer CHECK (pages >= 0),
        passages         integer NOT NULL DEFAULT 0 CHECK (passages >= 0),
        detail           text CHECK (length(detail) <= 300),
        indexed_at       timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (document_id, version),
        FOREIGN KEY (organization_id, document_id)
            REFERENCES workspace.documents (organization_id, id) ON DELETE CASCADE,
        FOREIGN KEY (document_id, version)
            REFERENCES workspace.document_versions (document_id, version) ON DELETE CASCADE
    )
    """,
    """
    CREATE TABLE workspace.document_passages (
        id               uuid PRIMARY KEY,
        organization_id  uuid NOT NULL,
        document_id      uuid NOT NULL,
        version          integer NOT NULL,
        page             integer CHECK (page >= 1),
        ordinal          integer NOT NULL CHECK (ordinal >= 1),
        content          text NOT NULL CHECK (length(content) BETWEEN 1 AND 4000),
        suspicious       boolean NOT NULL DEFAULT false,
        tsv              tsvector GENERATED ALWAYS AS
                             (to_tsvector('portuguese'::regconfig, content)) STORED,
        UNIQUE (document_id, version, ordinal),
        FOREIGN KEY (organization_id, document_id)
            REFERENCES workspace.documents (organization_id, id) ON DELETE CASCADE,
        FOREIGN KEY (document_id, version)
            REFERENCES workspace.document_versions (document_id, version) ON DELETE CASCADE
    )
    """,
    "CREATE INDEX document_passages_tsv_idx ON workspace.document_passages USING gin (tsv)",
    "CREATE INDEX document_passages_org_idx ON workspace.document_passages "
    "(organization_id, document_id, version)",
    """
    CREATE TABLE workspace.ai_requests (
        id               uuid PRIMARY KEY,
        organization_id  uuid NOT NULL,
        user_id          uuid NOT NULL,
        dossier_id       uuid,
        question         text NOT NULL CHECK (length(btrim(question)) BETWEEN 3 AND 2000),
        mode             text NOT NULL CHECK (mode IN ('extrativo', 'provedor')),
        provider         text CHECK (length(provider) <= 40),
        model            text CHECK (length(model) <= 80),
        response         jsonb NOT NULL CHECK (jsonb_typeof(response) = 'object'),
        input_tokens     integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
        output_tokens    integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
        cost_usd         numeric(12,6) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
        review_status    text NOT NULL DEFAULT 'pendente'
                         CHECK (review_status IN ('pendente', 'revisada')),
        reviewed_by      uuid REFERENCES core.users (id),
        reviewed_at      timestamptz,
        review_note      text CHECK (length(review_note) <= 2000),
        created_at       timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, id),
        FOREIGN KEY (organization_id, user_id)
            REFERENCES core.memberships (organization_id, user_id) ON DELETE CASCADE,
        FOREIGN KEY (organization_id, dossier_id)
            REFERENCES workspace.dossiers (organization_id, id) ON DELETE SET NULL (dossier_id),
        CHECK (review_status <> 'revisada' OR (reviewed_by IS NOT NULL
                                               AND reviewed_at IS NOT NULL))
    )
    """,
    "CREATE INDEX ai_requests_org_idx ON workspace.ai_requests (organization_id, created_at DESC)",
    # ------------------------------------------------------------------ RLS
    *[
        stmt
        for t in ("ai_settings", "document_indexing", "document_passages", "ai_requests")
        for stmt in (
            f"ALTER TABLE workspace.{t} ENABLE ROW LEVEL SECURITY",
            f"ALTER TABLE workspace.{t} FORCE ROW LEVEL SECURITY",
            f"CREATE POLICY owner_all ON workspace.{t} TO virtus_owner "
            "USING (true) WITH CHECK (true)",
        )
    ],
    f"""CREATE POLICY ai_settings_select ON workspace.ai_settings FOR SELECT TO virtus_runtime
        USING (organization_id = {ORG} AND {ROLE} IS NOT NULL)""",
    f"""CREATE POLICY ai_settings_write ON workspace.ai_settings FOR ALL TO virtus_runtime
        USING (organization_id = {ORG} AND {ROLE} = 'admin_org')
        WITH CHECK (organization_id = {ORG} AND {ROLE} = 'admin_org')""",
    *[
        stmt
        for t in ("document_indexing", "document_passages")
        for stmt in (
            f"""CREATE POLICY {t}_select ON workspace.{t} FOR SELECT TO virtus_runtime
                USING (organization_id = {ORG} AND {ROLE} IS NOT NULL)""",
            f"""CREATE POLICY {t}_write ON workspace.{t} FOR ALL TO virtus_runtime
                USING (organization_id = {ORG} AND {WRITE})
                WITH CHECK (organization_id = {ORG} AND {WRITE})""",
        )
    ],
    # Perguntas: o próprio autor; quem tem auditoria.ler ou ia.revisar vê as da organização.
    f"""CREATE POLICY ai_requests_select ON workspace.ai_requests FOR SELECT TO virtus_runtime
        USING (organization_id = {ORG} AND {ROLE} IS NOT NULL
               AND (user_id = {ME}
                    OR (SELECT core.current_has_permission('auditoria.ler'))
                    OR (SELECT core.current_has_permission('ia.revisar'))))""",
    f"""CREATE POLICY ai_requests_insert ON workspace.ai_requests FOR INSERT TO virtus_runtime
        WITH CHECK (organization_id = {ORG} AND user_id = {ME}
                    AND (SELECT core.current_has_permission('ia.usar')))""",
    f"""CREATE POLICY ai_requests_review ON workspace.ai_requests FOR UPDATE TO virtus_runtime
        USING (organization_id = {ORG} AND (SELECT core.current_has_permission('ia.revisar')))
        WITH CHECK (organization_id = {ORG}
                    AND (SELECT core.current_has_permission('ia.revisar')))""",
    "GRANT SELECT, INSERT, UPDATE ON workspace.ai_settings TO virtus_runtime",
    "GRANT SELECT, INSERT, UPDATE, DELETE ON workspace.document_indexing, "
    "workspace.document_passages TO virtus_runtime",
    "GRANT SELECT, INSERT ON workspace.ai_requests TO virtus_runtime",
    "GRANT UPDATE (review_status, reviewed_by, reviewed_at, review_note) "
    "ON workspace.ai_requests TO virtus_runtime",
    # ------------------------------------------------------------------ permissões
    """
    INSERT INTO core.permissions (code, description) VALUES
        ('ia.usar', 'Fazer perguntas ao assistente IA documental'),
        ('ia.configurar', 'Habilitar a IA, aceitar a política e definir o orçamento'),
        ('ia.revisar', 'Registrar a revisão humana de respostas da IA')
    """,
    """
    INSERT INTO core.role_permissions (role, permission_code)
    SELECT r.role, r.code FROM (VALUES
        ('admin_org', 'ia.usar'), ('admin_org', 'ia.configurar'), ('admin_org', 'ia.revisar'),
        ('gestor', 'ia.usar'), ('gestor', 'ia.revisar'),
        ('analista', 'ia.usar'),
        ('controle_interno', 'ia.usar'), ('controle_interno', 'ia.revisar')
    ) AS r(role, code)
    """,
    # Gasto do mês corrente (UTC, como a cobrança do provedor) da organização do contexto.
    f"""
    CREATE FUNCTION workspace.ia_gasto_mes() RETURNS numeric
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT coalesce(sum(cost_usd), 0)
          FROM workspace.ai_requests
         WHERE organization_id = core.current_org_id()
           AND core.current_member_role() IS NOT NULL
           AND created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
    $$
    """,
    "REVOKE ALL ON FUNCTION workspace.ia_gasto_mes() FROM PUBLIC",
    "GRANT EXECUTE ON FUNCTION workspace.ia_gasto_mes() TO virtus_runtime",
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS workspace.ia_gasto_mes()")
    op.execute(
        "DROP TABLE IF EXISTS workspace.ai_requests, workspace.document_passages, "
        "workspace.document_indexing, workspace.ai_settings"
    )
    op.execute(
        "DELETE FROM core.role_permissions WHERE permission_code IN "
        "('ia.usar', 'ia.configurar', 'ia.revisar')"
    )
    op.execute(
        "DELETE FROM core.permissions WHERE code IN ('ia.usar', 'ia.configurar', 'ia.revisar')"
    )
