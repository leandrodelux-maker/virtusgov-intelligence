"""alertas: eventos verificáveis, assinaturas (opt-in), outbox de entregas e relatórios

Revision ID: 0012
Revises: 0011
Create Date: 2026-11-24

- `public_data.change_events`: eventos derivados SOMENTE de registros oficiais de fontes ativas
  (com contrato verificado). Cada evento aponta para o registro bruto versionado
  (`source_record_id`, versão e hash SHA-256 do payload) — verificável. `event_key` é a chave de
  deduplicação (reprocessar nunca duplica). `seq` é a marca d'água das assinaturas.
- `workspace.alert_subscriptions`: opt-in por usuário/organização (RLS FORCE: só o próprio
  usuário). Fuso e hora local de envio para resumos; descadastro por token (só o hash fica aqui).
- `workspace.alert_notifications`: outbox. Estados pendente → enviando (lease + fencing) →
  enviado | falha_temporaria (backoff) | falhou | cancelado. Única por (assinatura, dedupe_key).
- O worker (papel `virtus_ingestion`) NÃO tem acesso ao schema `workspace` (invariante testada):
  usa só as funções SECURITY DEFINER `ingestion.alertas_gerar/reservar/concluir`, que conferem o
  acesso do usuário a cada passo e devolvem apenas o necessário para a entrega.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEFINER = "SECURITY DEFINER SET search_path = pg_catalog, pg_temp"
ME = "(SELECT core.current_user_id())"
ORG = "(SELECT core.current_org_id())"
ROLE = "(SELECT core.current_member_role())"
TIPOS = (
    "'emenda.documento', 'sancao.registro', 'convenio.registro', 'convenio.vigencia', "
    "'pncp.contratacao'"
)
# Chave do advisory lock que serializa detecção e geração (marca d'água consistente).
LOCK_ALERTAS = 7_311_002_013

UPGRADE = [
    f"""
    CREATE TABLE public_data.change_events (
        id                uuid PRIMARY KEY,
        seq               bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
        event_type        text NOT NULL CHECK (event_type IN ({TIPOS})),
        event_key         text NOT NULL UNIQUE CHECK (length(event_key) BETWEEN 5 AND 300),
        change            text NOT NULL CHECK (change IN ('novo', 'alterado', 'prazo')),
        source_id         uuid NOT NULL REFERENCES public_data.sources (id),
        source_record_id  uuid NOT NULL REFERENCES public_data.source_records (id),
        record_version    integer NOT NULL CHECK (record_version >= 1),
        payload_hash      bytea NOT NULL CHECK (length(payload_hash) = 32),
        municipality_code text REFERENCES public_data.municipalities (code_ibge),
        subject_code      text CHECK (length(subject_code) <= 80),
        title             text NOT NULL CHECK (length(title) BETWEEN 3 AND 300),
        details           jsonb NOT NULL DEFAULT '{{}}'::jsonb
                          CHECK (jsonb_typeof(details) = 'object'),
        official_url      text CHECK (official_url ~ '^https://'),
        reference_date    date,
        detected_at       timestamptz NOT NULL DEFAULT now()
    )
    """,
    "CREATE INDEX change_events_mun_idx ON public_data.change_events (municipality_code, seq)",
    "CREATE INDEX change_events_subject_idx ON public_data.change_events (subject_code, seq)",
    "CREATE INDEX change_events_detected_idx ON public_data.change_events (detected_at)",
    "GRANT SELECT ON public_data.change_events TO virtus_runtime",
    "GRANT SELECT, INSERT ON public_data.change_events TO virtus_ingestion",
    f"""
    CREATE TABLE workspace.alert_subscriptions (
        id                 uuid PRIMARY KEY,
        organization_id    uuid NOT NULL,
        user_id            uuid NOT NULL,
        name               text NOT NULL CHECK (length(btrim(name)) BETWEEN 3 AND 120),
        event_types        text[] NOT NULL CHECK (cardinality(event_types) BETWEEN 1 AND 5
                               AND event_types <@ ARRAY[{TIPOS}]::text[]),
        municipality_code  text REFERENCES public_data.municipalities (code_ibge),
        subject_code       text CHECK (subject_code ~ '^[0-9A-Z./-]{{4,40}}$'),
        channel            text NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'whatsapp')),
        destination        text CHECK (destination ~ '^[0-9]{{12,13}}$'),
        consent_at         timestamptz,
        frequency          text NOT NULL CHECK (frequency IN ('imediata', 'diaria', 'semanal')),
        send_hour          smallint NOT NULL DEFAULT 8 CHECK (send_hour BETWEEN 0 AND 23),
        weekday            smallint NOT NULL DEFAULT 1 CHECK (weekday BETWEEN 1 AND 7),
        timezone           text NOT NULL DEFAULT 'America/Sao_Paulo'
                           CHECK (timezone ~ '^[A-Za-z]+(/[A-Za-z_+-]+){{1,2}}$'),
        active             boolean NOT NULL DEFAULT true,
        opted_out_at       timestamptz,
        optout_token_hash  bytea NOT NULL UNIQUE CHECK (length(optout_token_hash) = 32),
        event_watermark    bigint NOT NULL DEFAULT 0,
        created_at         timestamptz NOT NULL DEFAULT now(),
        updated_at         timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, id),
        FOREIGN KEY (organization_id, user_id)
            REFERENCES core.memberships (organization_id, user_id) ON DELETE CASCADE,
        -- WhatsApp exige destino e consentimento explícito; e-mail não guarda destino.
        CHECK ((channel = 'whatsapp') = (destination IS NOT NULL)),
        CHECK (channel <> 'whatsapp' OR consent_at IS NOT NULL),
        CHECK (opted_out_at IS NULL OR NOT active)
    )
    """,
    "CREATE INDEX alert_subscriptions_user_idx ON workspace.alert_subscriptions "
    "(organization_id, user_id, created_at DESC)",
    """
    CREATE TABLE workspace.alert_notifications (
        id               uuid PRIMARY KEY,
        organization_id  uuid NOT NULL,
        subscription_id  uuid NOT NULL,
        user_id          uuid NOT NULL,
        kind             text NOT NULL CHECK (kind IN ('imediata', 'resumo')),
        dedupe_key       text NOT NULL CHECK (length(dedupe_key) BETWEEN 5 AND 120),
        event_ids        uuid[] NOT NULL CHECK (cardinality(event_ids) BETWEEN 1 AND 500),
        channel          text NOT NULL CHECK (channel IN ('email', 'whatsapp')),
        status           text NOT NULL DEFAULT 'pendente'
                         CHECK (status IN ('pendente', 'enviando', 'enviado', 'falha_temporaria',
                                           'falhou', 'cancelado')),
        attempts         integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 10),
        next_attempt_at  timestamptz NOT NULL DEFAULT now(),
        lease_token      uuid,
        lease_until      timestamptz,
        last_error       text CHECK (length(last_error) <= 300),
        cancel_reason    text CHECK (cancel_reason IN ('sem_acesso', 'descadastrado',
                                                       'assinatura_inativa', 'canal_desativado')),
        sent_at          timestamptz,
        created_at       timestamptz NOT NULL DEFAULT now(),
        updated_at       timestamptz NOT NULL DEFAULT now(),
        UNIQUE (subscription_id, dedupe_key),
        FOREIGN KEY (organization_id, subscription_id)
            REFERENCES workspace.alert_subscriptions (organization_id, id) ON DELETE CASCADE,
        CHECK (status <> 'enviado' OR sent_at IS NOT NULL),
        CHECK (status <> 'enviando' OR (lease_token IS NOT NULL AND lease_until IS NOT NULL)),
        CHECK (status <> 'cancelado' OR cancel_reason IS NOT NULL)
    )
    """,
    "CREATE INDEX alert_notifications_due_idx ON workspace.alert_notifications "
    "(next_attempt_at) WHERE status IN ('pendente', 'falha_temporaria', 'enviando')",
    "CREATE INDEX alert_notifications_user_idx ON workspace.alert_notifications "
    "(organization_id, user_id, created_at DESC)",
    """
    CREATE TABLE workspace.report_runs (
        id               uuid PRIMARY KEY,
        organization_id  uuid NOT NULL REFERENCES core.organizations (id) ON DELETE CASCADE,
        created_by       uuid NOT NULL REFERENCES core.users (id),
        kind             text NOT NULL CHECK (kind ~ '^[a-z_]{3,40}$'),
        format           text NOT NULL CHECK (format IN ('json', 'csv')),
        params           jsonb NOT NULL CHECK (jsonb_typeof(params) = 'object'),
        content_sha256   bytea NOT NULL CHECK (length(content_sha256) = 32),
        row_count        integer NOT NULL CHECK (row_count >= 0),
        created_at       timestamptz NOT NULL DEFAULT now()
    )
    """,
    "CREATE INDEX report_runs_org_idx ON workspace.report_runs (organization_id, created_at DESC)",
    # ------------------------------------------------------------------ RLS
    "ALTER TABLE workspace.alert_subscriptions ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE workspace.alert_subscriptions FORCE ROW LEVEL SECURITY",
    "ALTER TABLE workspace.alert_notifications ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE workspace.alert_notifications FORCE ROW LEVEL SECURITY",
    "ALTER TABLE workspace.report_runs ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE workspace.report_runs FORCE ROW LEVEL SECURITY",
    "CREATE POLICY owner_all ON workspace.alert_subscriptions TO virtus_owner "
    "USING (true) WITH CHECK (true)",
    "CREATE POLICY owner_all ON workspace.alert_notifications TO virtus_owner "
    "USING (true) WITH CHECK (true)",
    "CREATE POLICY owner_all ON workspace.report_runs TO virtus_owner "
    "USING (true) WITH CHECK (true)",
    # Assinaturas: cada usuário só vê e altera as PRÓPRIAS, na organização ativa.
    f"""CREATE POLICY alert_subscriptions_own ON workspace.alert_subscriptions
        FOR ALL TO virtus_runtime
        USING (organization_id = {ORG} AND user_id = {ME} AND {ROLE} IS NOT NULL)
        WITH CHECK (organization_id = {ORG} AND user_id = {ME} AND {ROLE} IS NOT NULL)""",
    # Entregas: o próprio usuário; quem tem auditoria.ler vê o registro da organização.
    f"""CREATE POLICY alert_notifications_select ON workspace.alert_notifications
        FOR SELECT TO virtus_runtime
        USING (organization_id = {ORG} AND {ROLE} IS NOT NULL
               AND (user_id = {ME} OR (SELECT core.current_has_permission('auditoria.ler'))))""",
    f"""CREATE POLICY report_runs_select ON workspace.report_runs FOR SELECT TO virtus_runtime
        USING (organization_id = {ORG} AND {ROLE} IS NOT NULL)""",
    f"""CREATE POLICY report_runs_insert ON workspace.report_runs FOR INSERT TO virtus_runtime
        WITH CHECK (organization_id = {ORG} AND created_by = {ME} AND {ROLE} IS NOT NULL)""",
    "GRANT SELECT, INSERT, DELETE ON workspace.alert_subscriptions TO virtus_runtime",
    "GRANT UPDATE (name, active, frequency, send_hour, weekday, timezone, event_types, "
    "updated_at) ON workspace.alert_subscriptions TO virtus_runtime",
    "GRANT SELECT ON workspace.alert_notifications TO virtus_runtime",
    "GRANT SELECT, INSERT ON workspace.report_runs TO virtus_runtime",
    # ------------------------------------------------------------------ permissões
    "INSERT INTO core.permissions (code, description) VALUES "
    "('alertas.receber', 'Assinar e receber alertas de dados oficiais')",
    "INSERT INTO core.role_permissions (role, permission_code) "
    "SELECT r, 'alertas.receber' FROM unnest(ARRAY['admin_org', 'gestor', 'analista', "
    "'controle_interno', 'leitor']) r",
    # ------------------------------------------------------------------ funções
    # Acesso efetivo de um usuário a uma organização para receber alertas.
    f"""
    CREATE FUNCTION workspace.alerta_tem_acesso(p_org uuid, p_user uuid) RETURNS boolean
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT EXISTS (
            SELECT 1
              FROM core.memberships m
              JOIN core.organizations o ON o.id = m.organization_id
              JOIN core.users u ON u.id = m.user_id
              JOIN core.role_permissions rp
                ON rp.role = m.role AND rp.permission_code = 'alertas.receber'
             WHERE m.organization_id = p_org AND m.user_id = p_user
               AND m.status = 'ativo' AND o.status = 'ativa' AND u.status = 'ativo'
        )
    $$
    """,
    # Escopo: assinatura com sujeito (CNPJ, código) casa só por sujeito; sem sujeito, casa pelo
    # município escolhido ou, na falta dele, pela cobertura da organização.
    f"""
    CREATE FUNCTION workspace.alerta_evento_no_escopo(p_event_mun text, p_event_subject text,
        p_org uuid, p_sub_mun text, p_sub_subject text) RETURNS boolean
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT CASE
            WHEN p_sub_subject IS NOT NULL THEN p_event_subject = p_sub_subject
            WHEN p_sub_mun IS NOT NULL THEN p_event_mun = p_sub_mun
            ELSE p_event_mun IS NOT NULL AND (
                EXISTS (SELECT 1 FROM core.organization_municipalities om
                         WHERE om.organization_id = p_org AND om.municipality_code = p_event_mun)
                OR EXISTS (SELECT 1 FROM core.organizations o
                            WHERE o.id = p_org AND o.municipality_code_ibge = p_event_mun))
        END
    $$
    """,
    # Gera notificações (imediatas e resumos vencidos no fuso de cada assinatura).
    # Idempotente: UNIQUE (subscription_id, dedupe_key) + marca d'água por assinatura.
    f"""
    CREATE FUNCTION ingestion.alertas_gerar(p_now timestamptz) RETURNS integer
    LANGUAGE plpgsql VOLATILE {DEFINER} AS $$
    DECLARE
        v_max     bigint;
        v_total   integer := 0;
        v_n       integer;
        v_local   timestamp;
        v_key     text;
        v_ids     uuid[];
        v_last    bigint;
        s         record;
    BEGIN
        PERFORM pg_advisory_xact_lock({LOCK_ALERTAS});
        SELECT coalesce(max(seq), 0) INTO v_max FROM public_data.change_events;
        FOR s IN
            SELECT a.* FROM workspace.alert_subscriptions a
             WHERE a.active AND a.opted_out_at IS NULL AND a.event_watermark < v_max
             ORDER BY a.id
             FOR UPDATE SKIP LOCKED
        LOOP
            IF NOT workspace.alerta_tem_acesso(s.organization_id, s.user_id) THEN
                -- Sem acesso, sem alertas: o período sem acesso não é entregue depois.
                UPDATE workspace.alert_subscriptions SET event_watermark = v_max
                 WHERE id = s.id;
                CONTINUE;
            END IF;
            v_local := p_now AT TIME ZONE s.timezone;
            IF s.frequency = 'imediata' THEN
                INSERT INTO workspace.alert_notifications (id, organization_id, subscription_id,
                    user_id, kind, dedupe_key, event_ids, channel)
                SELECT gen_random_uuid(), s.organization_id, s.id, s.user_id, 'imediata',
                       'evento:' || e.id, ARRAY[e.id], s.channel
                  FROM public_data.change_events e
                 WHERE e.seq > s.event_watermark AND e.seq <= v_max
                   AND e.event_type = ANY (s.event_types)
                   AND workspace.alerta_evento_no_escopo(e.municipality_code, e.subject_code,
                           s.organization_id, s.municipality_code, s.subject_code)
                ON CONFLICT (subscription_id, dedupe_key) DO NOTHING;
                GET DIAGNOSTICS v_n = ROW_COUNT;
            ELSE
                -- Resumo só depois da hora local de envio (e no dia da semana, se semanal).
                IF extract(hour FROM v_local) < s.send_hour
                   OR (s.frequency = 'semanal' AND extract(isodow FROM v_local) <> s.weekday) THEN
                    CONTINUE;
                END IF;
                v_key := CASE s.frequency
                    WHEN 'diaria' THEN 'resumo:diaria:' || to_char(v_local, 'YYYY-MM-DD')
                    ELSE 'resumo:semanal:' || to_char(v_local, 'IYYY-"W"IW') END;
                SELECT array_agg(q.id ORDER BY q.seq), max(q.seq) INTO v_ids, v_last
                  FROM (SELECT e.id, e.seq FROM public_data.change_events e
                         WHERE e.seq > s.event_watermark AND e.seq <= v_max
                           AND e.event_type = ANY (s.event_types)
                           AND workspace.alerta_evento_no_escopo(e.municipality_code,
                                   e.subject_code, s.organization_id, s.municipality_code,
                                   s.subject_code)
                         ORDER BY e.seq LIMIT 500) q;
                IF v_ids IS NULL THEN
                    UPDATE workspace.alert_subscriptions SET event_watermark = v_max
                     WHERE id = s.id;
                    CONTINUE;  -- nada novo no escopo: não há resumo vazio
                END IF;
                INSERT INTO workspace.alert_notifications (id, organization_id, subscription_id,
                    user_id, kind, dedupe_key, event_ids, channel)
                VALUES (gen_random_uuid(), s.organization_id, s.id, s.user_id, 'resumo', v_key,
                        v_ids, s.channel)
                ON CONFLICT (subscription_id, dedupe_key) DO NOTHING;
                GET DIAGNOSTICS v_n = ROW_COUNT;
                IF v_n = 0 THEN
                    CONTINUE;  -- resumo deste período já existe: os eventos vão ao próximo
                END IF;
                v_total := v_total + 1;
                -- Excedente (> 500) fica para o próximo resumo.
                UPDATE workspace.alert_subscriptions
                   SET event_watermark = CASE WHEN cardinality(v_ids) = 500 THEN v_last
                                              ELSE v_max END
                 WHERE id = s.id;
                CONTINUE;
            END IF;
            v_total := v_total + v_n;
            UPDATE workspace.alert_subscriptions SET event_watermark = v_max WHERE id = s.id;
        END LOOP;
        RETURN v_total;
    END
    $$
    """,
    # Reserva entregas vencidas para envio (lease + fencing). Cancela as de quem perdeu acesso
    # ou descadastrou. Lease vencido (worker caiu durante o envio) volta a ser elegível.
    f"""
    CREATE FUNCTION ingestion.alertas_reservar(p_limit integer, p_lease_seconds integer)
    RETURNS TABLE (id uuid, organization_id uuid, user_id uuid, subscription_id uuid,
                   kind text, channel text, event_ids uuid[], attempts integer,
                   lease_token uuid, email text, display_name text, destination text,
                   timezone text, subscription_name text)
    LANGUAGE plpgsql VOLATILE {DEFINER} AS $$
    #variable_conflict use_column
    DECLARE
        n record;
        v_lease uuid;
    BEGIN
        FOR n IN
            SELECT x.id, x.organization_id, x.user_id, x.subscription_id, x.kind, x.channel,
                   x.event_ids, x.attempts,
                   s.active, s.opted_out_at, s.destination, s.timezone, s.name
              FROM workspace.alert_notifications x
              JOIN workspace.alert_subscriptions s ON s.id = x.subscription_id
             WHERE (x.status IN ('pendente', 'falha_temporaria') AND x.next_attempt_at <= now())
                OR (x.status = 'enviando' AND x.lease_until < now())
             ORDER BY x.next_attempt_at, x.id
             LIMIT p_limit
             FOR UPDATE OF x SKIP LOCKED
        LOOP
            IF n.attempts >= 5 THEN
                -- Lease venceu de novo na última tentativa (worker caiu durante o envio).
                UPDATE workspace.alert_notifications AS t
                   SET status = 'falhou', lease_token = NULL, lease_until = NULL,
                       last_error = 'lease expirado na última tentativa', updated_at = now()
                 WHERE t.id = n.id;
                CONTINUE;
            END IF;
            IF n.opted_out_at IS NOT NULL OR NOT n.active THEN
                UPDATE workspace.alert_notifications AS t
                   SET status = 'cancelado', lease_token = NULL, lease_until = NULL,
                       cancel_reason = CASE WHEN n.opted_out_at IS NOT NULL
                                            THEN 'descadastrado' ELSE 'assinatura_inativa' END,
                       updated_at = now()
                 WHERE t.id = n.id;
                CONTINUE;
            END IF;
            IF NOT workspace.alerta_tem_acesso(n.organization_id, n.user_id) THEN
                UPDATE workspace.alert_notifications AS t
                   SET status = 'cancelado', cancel_reason = 'sem_acesso', lease_token = NULL,
                       lease_until = NULL, updated_at = now()
                 WHERE t.id = n.id;
                CONTINUE;
            END IF;
            v_lease := gen_random_uuid();
            UPDATE workspace.alert_notifications AS t
               SET status = 'enviando', lease_token = v_lease,
                   lease_until = now() + make_interval(secs => p_lease_seconds),
                   attempts = t.attempts + 1, updated_at = now()
             WHERE t.id = n.id;
            RETURN QUERY
                SELECT n.id, n.organization_id, n.user_id, n.subscription_id, n.kind, n.channel,
                       n.event_ids, n.attempts + 1, v_lease, u.email_normalized, u.display_name,
                       n.destination, n.timezone, n.name
                  FROM core.users u WHERE u.id = n.user_id;
        END LOOP;
    END
    $$
    """,
    # Conclui uma entrega reservada. Só vale com o lease vigente (fencing): um worker atrasado
    # não sobrescreve o resultado de outro. Falha: backoff exponencial até 5 tentativas.
    # p_cancel (ex.: 'canal_desativado') encerra sem novas tentativas.
    f"""
    CREATE FUNCTION ingestion.alertas_concluir(p_id uuid, p_lease uuid, p_ok boolean,
                                               p_error text, p_cancel text)
    RETURNS boolean LANGUAGE plpgsql VOLATILE {DEFINER} AS $$
    DECLARE v_n integer;
    BEGIN
        UPDATE workspace.alert_notifications AS t
           SET status = CASE WHEN p_ok THEN 'enviado'
                             WHEN p_cancel IS NOT NULL THEN 'cancelado'
                             WHEN t.attempts >= 5 THEN 'falhou'
                             ELSE 'falha_temporaria' END,
               cancel_reason = CASE WHEN p_ok THEN NULL ELSE p_cancel END,
               sent_at = CASE WHEN p_ok THEN now() ELSE NULL END,
               next_attempt_at = CASE WHEN p_ok OR p_cancel IS NOT NULL THEN t.next_attempt_at
                                      ELSE now() + make_interval(mins => power(2, t.attempts)::int)
                                 END,
               last_error = CASE WHEN p_ok THEN NULL ELSE left(p_error, 300) END,
               lease_token = NULL, lease_until = NULL, updated_at = now()
         WHERE t.id = p_id AND t.lease_token = p_lease AND t.status = 'enviando';
        GET DIAGNOSTICS v_n = ROW_COUNT;
        RETURN v_n = 1;
    END
    $$
    """,
    # Descadastro pelo link do e-mail: só o HASH do token é conhecido pelo banco.
    f"""
    CREATE FUNCTION workspace.alertas_descadastrar(p_token_hash bytea) RETURNS boolean
    LANGUAGE plpgsql VOLATILE {DEFINER} AS $$
    DECLARE v_id uuid;
    BEGIN
        UPDATE workspace.alert_subscriptions
           SET active = false, opted_out_at = coalesce(opted_out_at, now()), updated_at = now()
         WHERE optout_token_hash = p_token_hash
        RETURNING id INTO v_id;
        IF v_id IS NULL THEN
            RETURN false;
        END IF;
        UPDATE workspace.alert_notifications
           SET status = 'cancelado', cancel_reason = 'descadastrado', lease_token = NULL,
               lease_until = NULL, updated_at = now()
         WHERE subscription_id = v_id AND status IN ('pendente', 'falha_temporaria');
        RETURN true;
    END
    $$
    """,
    "REVOKE ALL ON FUNCTION workspace.alerta_tem_acesso(uuid, uuid), "
    "workspace.alerta_evento_no_escopo(text, text, uuid, text, text), "
    "ingestion.alertas_gerar(timestamptz), ingestion.alertas_reservar(integer, integer), "
    "ingestion.alertas_concluir(uuid, uuid, boolean, text, text), "
    "workspace.alertas_descadastrar(bytea) FROM PUBLIC",
    "GRANT EXECUTE ON FUNCTION ingestion.alertas_gerar(timestamptz), "
    "ingestion.alertas_reservar(integer, integer), "
    "ingestion.alertas_concluir(uuid, uuid, boolean, text, text) TO virtus_ingestion",
    "GRANT EXECUTE ON FUNCTION workspace.alertas_descadastrar(bytea) TO virtus_runtime",
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    op.execute(
        "DROP FUNCTION IF EXISTS workspace.alertas_descadastrar(bytea), "
        "ingestion.alertas_concluir(uuid, uuid, boolean, text, text), "
        "ingestion.alertas_reservar(integer, integer), ingestion.alertas_gerar(timestamptz), "
        "workspace.alerta_evento_no_escopo(text, text, uuid, text, text), "
        "workspace.alerta_tem_acesso(uuid, uuid)"
    )
    op.execute(
        "DROP TABLE IF EXISTS workspace.report_runs, workspace.alert_notifications, "
        "workspace.alert_subscriptions, public_data.change_events"
    )
    op.execute("DELETE FROM core.role_permissions WHERE permission_code = 'alertas.receber'")
    op.execute("DELETE FROM core.permissions WHERE code = 'alertas.receber'")
