"""métricas de operação para a administração da plataforma

Revision ID: 0015
Revises: 0014
Create Date: 2026-11-24

`core.metricas_operacao()` (SECURITY DEFINER, só admin da plataforma) agrega o que OPERACAO.md
pede monitorar: tamanho do banco e das maiores tabelas, fila de jobs (por status e idade do mais
antigo), dead letters recentes, frescor das fontes ativas, outbox de alertas, gasto de IA do mês
e organizações por status. Só contagens e datas — nenhum conteúdo de tenant.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0015"
down_revision: str | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEFINER = "SECURITY DEFINER SET search_path = pg_catalog, pg_temp"

FUNCAO = f"""
CREATE FUNCTION core.metricas_operacao() RETURNS jsonb
LANGUAGE plpgsql STABLE {DEFINER} AS $$
BEGIN
    IF NOT core.is_platform_admin() THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'somente admin da plataforma';
    END IF;
    RETURN jsonb_build_object(
        -- Tabelas da aplicação com índices e TOAST (pg_database_size exigiria CONNECT ao
        -- dono da função, que é NOLOGIN; não ampliamos privilégio para isso).
        'banco_bytes', (
            SELECT coalesce(sum(pg_total_relation_size(c.oid)), 0)::bigint
              FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE c.relkind IN ('r', 'm')
               AND n.nspname IN ('core', 'public_data', 'workspace', 'ingestion', 'audit',
                                 'app_meta')),
        'maiores_tabelas', (
            SELECT coalesce(jsonb_agg(t ORDER BY t.bytes DESC), '[]'::jsonb) FROM (
                SELECT n.nspname || '.' || c.relname AS tabela,
                       pg_total_relation_size(c.oid) AS bytes
                  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE c.relkind = 'r'
                   AND n.nspname IN ('core', 'public_data', 'workspace', 'ingestion', 'audit')
                 ORDER BY 2 DESC LIMIT 10) t),
        'fila', (
            SELECT coalesce(jsonb_object_agg(status, n), '{{}}'::jsonb)
              FROM (SELECT status, count(*) AS n FROM ingestion.jobs GROUP BY status) x),
        'fila_mais_antiga_segundos', (
            SELECT extract(epoch FROM now() - min(run_after))::bigint
              FROM ingestion.jobs WHERE status = 'queued' AND run_after <= now()),
        'leases_vencidos', (
            SELECT count(*) FROM ingestion.jobs
             WHERE status = 'running' AND lease_until < now()),
        'dead_letters_7d', (
            SELECT count(*) FROM ingestion.dead_letters
             WHERE failed_at > now() - interval '7 days'),
        'fontes', (
            SELECT coalesce(jsonb_agg(f ORDER BY f.codigo), '[]'::jsonb) FROM (
                SELECT s.code AS codigo,
                       (SELECT max(r.finished_at) FROM ingestion.sync_runs r
                         WHERE r.source_id = s.id AND r.status = 'sucesso') AS ultima_ok,
                       (SELECT max(r.finished_at) FROM ingestion.sync_runs r
                         WHERE r.source_id = s.id AND r.status = 'falha') AS ultima_falha,
                       (SELECT count(*) FROM ingestion.sync_runs r
                         WHERE r.source_id = s.id AND r.status = 'falha'
                           AND r.started_at > now() - interval '24 hours') AS falhas_24h
                  FROM public_data.sources s WHERE s.status = 'ativo') f),
        'alertas', (
            SELECT coalesce(jsonb_object_agg(status, n), '{{}}'::jsonb)
              FROM (SELECT status, count(*) AS n FROM workspace.alert_notifications
                     GROUP BY status) x),
        'ia_gasto_mes_usd', (
            SELECT coalesce(sum(cost_usd), 0) FROM workspace.ai_requests
             WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),
        'organizacoes', (
            SELECT coalesce(jsonb_object_agg(status, n), '{{}}'::jsonb)
              FROM (SELECT status, count(*) AS n FROM core.organizations GROUP BY status) x)
    );
END
$$
"""


def upgrade() -> None:
    op.execute(FUNCAO)
    op.execute("REVOKE ALL ON FUNCTION core.metricas_operacao() FROM PUBLIC")
    op.execute("GRANT EXECUTE ON FUNCTION core.metricas_operacao() TO virtus_runtime")


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS core.metricas_operacao()")
