"""manutenção: limpeza periódica, retenção/expurgo e exportação assíncrona (P12, P16, P28)

Revision ID: 0019
Revises: 0018
Create Date: 2026-11-24

- P12: `ingestion.manutencao_limpeza()` apaga limites de tentativa velhos, sessões encerradas ou
  vencidas há 30 dias, redefinições de senha vencidas e convites NÃO aceitos vencidos/revogados
  há 30 dias (aceitos ficam como trilha).
- P16: documento excluído logicamente (`deleted_at`) só tem os arquivos expurgados depois da
  carência E do fim da retenção (`retention_until`). As linhas de versão ficam (hash, tamanho e
  autoria são trilha de auditoria) com `purged_at`; o texto indexado para a IA é apagado.
- P28: organização encerrada cujo `purge_after` passou tem os dados de trabalho apagados (dossiês,
  documentos, publicações, membros, convites, marca, IA, alertas, importações, exportações).
  Ficam: o registro da organização (`purged_at`), plano/faturas (obrigação fiscal) e a trilha de
  auditoria (append-only). Os arquivos são apagados pelo worker com a lista devolvida.
- Exportação assíncrona (> 200 MB): `workspace.exports`, gerada pela API no contexto (RLS) de quem
  pediu; o worker só expira arquivos vencidos e marca como falha o que travou.
Tudo é executado pelo worker (papel ingestion) via funções SECURITY DEFINER do schema
`ingestion`; o worker continua SEM acesso direto ao schema `workspace`.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0019"
down_revision: str | None = "0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEFINER = "SECURITY DEFINER SET search_path = pg_catalog, pg_temp"
ORG = "(SELECT core.current_org_id())"
ROLE = "(SELECT core.current_member_role())"

FUNCOES = (
    "ingestion.manutencao_limpeza()",
    "ingestion.manutencao_expurgar_documentos(integer, integer)",
    "ingestion.manutencao_expurgar_organizacoes(integer)",
    "ingestion.manutencao_exportacoes()",
    "ingestion.manutencao_situacao_organizacoes(uuid[])",
    "ingestion.manutencao_chaves_vivas(uuid, text[])",
)

GUARDA = f"""
CREATE OR REPLACE FUNCTION core.guard_last_admin() RETURNS trigger
LANGUAGE plpgsql {DEFINER} AS $$
BEGIN
    IF OLD.role = 'admin_org' AND OLD.status = 'ativo' AND (
           TG_OP = 'DELETE' OR NEW.role <> 'admin_org' OR NEW.status <> 'ativo') THEN
        PERFORM 1 FROM core.organizations WHERE id = OLD.organization_id FOR UPDATE;
        IF NOT FOUND THEN
            RETURN COALESCE(NEW, OLD);  -- organização sendo excluída (cascata)
        END IF;
        -- EXPURGO --
        IF NOT EXISTS (
            SELECT 1 FROM core.memberships
             WHERE organization_id = OLD.organization_id
               AND user_id <> OLD.user_id
               AND role = 'admin_org' AND status = 'ativo'
        ) THEN
            RAISE EXCEPTION 'a organização precisa de ao menos um administrador ativo'
                USING ERRCODE = 'check_violation', HINT = 'ultimo_admin';
        END IF;
    END IF;
    RETURN COALESCE(NEW, OLD);
END
$$
"""
MARCA_EXPURGO = "        -- EXPURGO --\n"
GUARDA_ANTIGA = GUARDA.replace(MARCA_EXPURGO, "")
GUARDA_NOVA = GUARDA.replace(
    MARCA_EXPURGO,
    "        IF EXISTS (SELECT 1 FROM core.organizations\n"
    "                    WHERE id = OLD.organization_id AND purged_at IS NOT NULL) THEN\n"
    "            RETURN COALESCE(NEW, OLD);  -- expurgo após encerramento (P28)\n"
    "        END IF;\n",
)

UPGRADE = [
    "ALTER TABLE workspace.document_versions ADD COLUMN purged_at timestamptz",
    "ALTER TABLE core.organizations ADD COLUMN purged_at timestamptz",
    GUARDA_NOVA,
    """
    CREATE TABLE workspace.exports (
        id               uuid PRIMARY KEY,
        organization_id  uuid NOT NULL REFERENCES core.organizations (id) ON DELETE CASCADE,
        requested_by     uuid NOT NULL REFERENCES core.users (id),
        status           text NOT NULL DEFAULT 'pendente'
                         CHECK (status IN ('pendente', 'processando', 'pronta', 'falha',
                                           'expirada')),
        storage_key      text CHECK (storage_key ~ '^[0-9a-f]{64}$'),
        size_bytes       bigint CHECK (size_bytes >= 0),
        sha256           bytea CHECK (length(sha256) = 32),
        error            text CHECK (length(error) <= 500),
        created_at       timestamptz NOT NULL DEFAULT now(),
        started_at       timestamptz,
        finished_at      timestamptz,
        expires_at       timestamptz,
        UNIQUE (organization_id, id),
        CHECK (status <> 'pronta'
               OR (storage_key IS NOT NULL AND sha256 IS NOT NULL AND expires_at IS NOT NULL))
    )
    """,
    "CREATE INDEX exports_org_idx ON workspace.exports (organization_id, created_at DESC)",
    "ALTER TABLE workspace.exports ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE workspace.exports FORCE ROW LEVEL SECURITY",
    "CREATE POLICY owner_all ON workspace.exports TO virtus_owner USING (true) WITH CHECK (true)",
    f"""CREATE POLICY exports_admin_org ON workspace.exports FOR ALL TO virtus_runtime
        USING (organization_id = {ORG} AND {ROLE} = 'admin_org')
        WITH CHECK (organization_id = {ORG} AND {ROLE} = 'admin_org')""",
    "GRANT SELECT, INSERT, UPDATE ON workspace.exports TO virtus_runtime",
    # ------------------------------------------------------------------ P12
    f"""
    CREATE FUNCTION ingestion.manutencao_limpeza() RETURNS jsonb
    LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE v_limites int; v_sessoes int; v_redefinicoes int; v_convites int;
    BEGIN
        -- A maior janela de limite de tentativa usada pela aplicação é de 1 dia.
        DELETE FROM core.rate_limits WHERE window_start < now() - interval '2 days';
        GET DIAGNOSTICS v_limites = ROW_COUNT;
        DELETE FROM core.sessions
         WHERE coalesce(revoked_at, least(idle_expires_at, absolute_expires_at))
               < now() - interval '30 days';
        GET DIAGNOSTICS v_sessoes = ROW_COUNT;
        DELETE FROM core.password_resets WHERE expires_at < now() - interval '7 days';
        GET DIAGNOSTICS v_redefinicoes = ROW_COUNT;
        DELETE FROM core.invitations
         WHERE accepted_at IS NULL
           AND coalesce(revoked_at, expires_at) < now() - interval '30 days';
        GET DIAGNOSTICS v_convites = ROW_COUNT;
        RETURN jsonb_build_object('limites', v_limites, 'sessoes', v_sessoes,
                                  'redefinicoes', v_redefinicoes, 'convites', v_convites);
    END
    $$
    """,
    # ------------------------------------------------------------------ P16
    f"""
    CREATE FUNCTION ingestion.manutencao_expurgar_documentos(p_carencia_dias integer,
                                                             p_limite integer)
    RETURNS TABLE (organization_id uuid, storage_key text)
    LANGUAGE plpgsql {DEFINER} AS $$
    #variable_conflict use_column
    BEGIN
        RETURN QUERY
        WITH alvo AS (
            SELECT v.id
              FROM workspace.document_versions v
              JOIN workspace.documents d ON d.id = v.document_id
             WHERE v.purged_at IS NULL
               AND d.deleted_at IS NOT NULL
               AND d.deleted_at < now() - make_interval(days => p_carencia_dias)
               AND (d.retention_until IS NULL OR d.retention_until < current_date)
             ORDER BY d.deleted_at
             LIMIT p_limite
             FOR UPDATE OF v SKIP LOCKED
        ), marcadas AS (
            UPDATE workspace.document_versions v SET purged_at = now()
              FROM alvo WHERE v.id = alvo.id
            RETURNING v.organization_id, v.storage_key, v.document_id, v.version
        ), passagens AS (
            DELETE FROM workspace.document_passages p USING marcadas m
             WHERE p.document_id = m.document_id AND p.version = m.version
        ), indices AS (
            DELETE FROM workspace.document_indexing i USING marcadas m
             WHERE i.document_id = m.document_id AND i.version = m.version
        )
        SELECT m.organization_id, m.storage_key FROM marcadas m;
    END
    $$
    """,
    # ------------------------------------------------------------------ P28
    f"""
    CREATE FUNCTION ingestion.manutencao_expurgar_organizacoes(p_limite integer)
    RETURNS SETOF uuid
    LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE v_org uuid; v_tabela text;
    BEGIN
        FOR v_org IN
            SELECT id FROM core.organizations
             WHERE closed_at IS NOT NULL AND purged_at IS NULL
               AND purge_after IS NOT NULL AND purge_after < current_date
             ORDER BY purge_after
             LIMIT p_limite
             FOR UPDATE SKIP LOCKED
        LOOP
            DELETE FROM public_data.portal_publications WHERE organization_id = v_org;
            DELETE FROM workspace.publications WHERE organization_id = v_org;
            DELETE FROM workspace.dossiers WHERE organization_id = v_org;
            DELETE FROM workspace.import_batches WHERE organization_id = v_org;
            DELETE FROM workspace.alert_subscriptions WHERE organization_id = v_org;
            -- Qualquer outra tabela de workspace (inclusive futuras) com organization_id.
            FOR v_tabela IN
                SELECT c.table_name FROM information_schema.columns c
                 WHERE c.table_schema = 'workspace' AND c.column_name = 'organization_id'
                 ORDER BY c.table_name
            LOOP
                EXECUTE format('DELETE FROM workspace.%I WHERE organization_id = $1', v_tabela)
                  USING v_org;
            END LOOP;
            -- Marca antes: a trava do último administrador libera organização expurgada.
            UPDATE core.organizations SET purged_at = now(), updated_at = now()
             WHERE id = v_org;
            DELETE FROM core.invitations WHERE organization_id = v_org;
            DELETE FROM core.memberships WHERE organization_id = v_org;
            DELETE FROM core.organization_branding WHERE organization_id = v_org;
            DELETE FROM core.organization_municipalities WHERE organization_id = v_org;
            RETURN NEXT v_org;
        END LOOP;
    END
    $$
    """,
    f"""
    CREATE FUNCTION ingestion.manutencao_exportacoes()
    RETURNS TABLE (organization_id uuid, storage_key text)
    LANGUAGE plpgsql {DEFINER} AS $$
    #variable_conflict use_column
    BEGIN
        -- API reiniciada no meio da geração: não deixar "processando" para sempre.
        UPDATE workspace.exports SET status = 'falha', finished_at = now(),
               error = 'Geração interrompida; solicite novamente.'
         WHERE status IN ('pendente', 'processando') AND created_at < now() - interval '6 hours';
        RETURN QUERY
        WITH vencidas AS (
            UPDATE workspace.exports e SET status = 'expirada'
             WHERE e.status = 'pronta' AND e.expires_at < now()
            RETURNING e.organization_id, e.storage_key
        )
        SELECT v.organization_id, v.storage_key FROM vencidas v;
    END
    $$
    """,
    # Varredura de órfãos: o worker lista diretórios/arquivos e pergunta o que ainda vale.
    f"""
    CREATE FUNCTION ingestion.manutencao_situacao_organizacoes(p_ids uuid[])
    RETURNS TABLE (id uuid, expurgada boolean)
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT o.id, o.purged_at IS NOT NULL FROM core.organizations o WHERE o.id = ANY(p_ids)
    $$
    """,
    f"""
    CREATE FUNCTION ingestion.manutencao_chaves_vivas(p_org uuid, p_chaves text[])
    RETURNS text[]
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT coalesce(array_agg(k), ARRAY[]::text[]) FROM unnest(p_chaves) AS k
         WHERE EXISTS (SELECT 1 FROM workspace.document_versions v
                        WHERE v.organization_id = p_org AND v.storage_key = k
                          AND v.purged_at IS NULL)
            OR EXISTS (SELECT 1 FROM core.organization_branding b
                        WHERE b.organization_id = p_org AND b.logo_storage_key = k)
            OR EXISTS (SELECT 1 FROM workspace.exports e
                        WHERE e.organization_id = p_org AND e.storage_key = k
                          AND e.status IN ('pendente', 'processando', 'pronta'))
    $$
    """,
    f"REVOKE ALL ON FUNCTION {', '.join(FUNCOES)} FROM PUBLIC",
    f"GRANT EXECUTE ON FUNCTION {', '.join(FUNCOES)} TO virtus_ingestion",
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION IF EXISTS {', '.join(FUNCOES)}")
    op.execute(GUARDA_ANTIGA)
    op.execute("DROP TABLE IF EXISTS workspace.exports")
    op.execute("ALTER TABLE core.organizations DROP COLUMN IF EXISTS purged_at")
    op.execute("ALTER TABLE workspace.document_versions DROP COLUMN IF EXISTS purged_at")
