"""identidade e isolamento: organizações, usuários, memberships, sessões, convites, RLS

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-24

Modelo de segurança (ADR 0001 D3/D8):
- RLS ENABLE + FORCE em toda tabela privada. Policies explícitas `TO virtus_runtime`;
  `virtus_owner` tem policy irrestrita usada apenas por funções SECURITY DEFINER e migrações.
- Contexto por transação: app.user_id, app.organization_id, app.platform_admin (set_config local).
- Defesa em profundidade: além do GUC, as policies exigem membership ativo do usuário na
  organização do contexto (core.current_member_role()) — GUC errado não abre dados.
- Funções DEFINER: search_path fixo, nomes qualificados, EXECUTE revogado de PUBLIC.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ROLES = "('admin_org', 'gestor', 'analista', 'controle_interno', 'leitor')"
EMAIL_CHECK = (
    "CHECK (email_normalized = lower(email_normalized) "
    "AND length(email_normalized) BETWEEN 3 AND 254 "
    "AND email_normalized ~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$')"
)
DEFINER = "SECURITY DEFINER SET search_path = pg_catalog, pg_temp"

TABLES = [
    """
    CREATE TABLE core.organizations (
        id          uuid PRIMARY KEY,
        name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 3 AND 200),
        type        text NOT NULL
                    CHECK (type IN ('prefeitura', 'fundo', 'secretaria', 'camara',
                                    'consorcio', 'outro')),
        slug        text NOT NULL UNIQUE
                    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 80),
        cnpj        text CHECK (cnpj ~ '^[0-9]{14}$'),
        municipality_code_ibge text CHECK (municipality_code_ibge ~ '^[0-9]{7}$'),
        status      text NOT NULL DEFAULT 'ativa'
                    CHECK (status IN ('ativa', 'suspensa', 'encerrada')),
        created_at  timestamptz NOT NULL DEFAULT now(),
        updated_at  timestamptz NOT NULL DEFAULT now()
    )
    """,
    f"""
    CREATE TABLE core.users (
        id                    uuid PRIMARY KEY,
        email_normalized      text NOT NULL UNIQUE {EMAIL_CHECK},
        display_name          text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 2 AND 120),
        password_hash         text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
        status                text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'bloqueado')),
        is_platform_admin     boolean NOT NULL DEFAULT false,
        mfa_secret_encrypted  bytea,
        mfa_enabled_at        timestamptz,
        mfa_last_step         bigint,
        failed_logins         integer NOT NULL DEFAULT 0 CHECK (failed_logins >= 0),
        locked_until          timestamptz,
        password_changed_at   timestamptz NOT NULL DEFAULT now(),
        last_login_at         timestamptz,
        created_at            timestamptz NOT NULL DEFAULT now(),
        updated_at            timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT users_mfa_enabled_has_secret
            CHECK (mfa_enabled_at IS NULL OR mfa_secret_encrypted IS NOT NULL)
    )
    """,
    f"""
    CREATE TABLE core.memberships (
        organization_id  uuid NOT NULL REFERENCES core.organizations (id) ON DELETE CASCADE,
        user_id          uuid NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
        role             text NOT NULL CHECK (role IN {ROLES}),
        status           text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'suspenso')),
        invited_by       uuid REFERENCES core.users (id),
        created_at       timestamptz NOT NULL DEFAULT now(),
        updated_at       timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (organization_id, user_id)
    )
    """,
    "CREATE INDEX memberships_user_idx ON core.memberships (user_id)",
    """
    CREATE TABLE core.permissions (
        code         text PRIMARY KEY CHECK (code ~ '^[a-z_]+\\.[a-z_]+$'),
        description  text NOT NULL
    )
    """,
    f"""
    CREATE TABLE core.role_permissions (
        role             text NOT NULL CHECK (role IN {ROLES}),
        permission_code  text NOT NULL REFERENCES core.permissions (code) ON DELETE CASCADE,
        PRIMARY KEY (role, permission_code)
    )
    """,
    f"""
    CREATE TABLE core.invitations (
        id                uuid PRIMARY KEY,
        organization_id   uuid NOT NULL REFERENCES core.organizations (id) ON DELETE CASCADE,
        email_normalized  text NOT NULL {EMAIL_CHECK},
        role              text NOT NULL CHECK (role IN {ROLES}),
        token_hash        bytea NOT NULL UNIQUE CHECK (length(token_hash) = 32),
        invited_by        uuid NOT NULL REFERENCES core.users (id),
        expires_at        timestamptz NOT NULL,
        accepted_at       timestamptz,
        accepted_by       uuid REFERENCES core.users (id),
        revoked_at        timestamptz,
        created_at        timestamptz NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE UNIQUE INDEX invitations_pending_uq ON core.invitations (organization_id, email_normalized)
        WHERE accepted_at IS NULL AND revoked_at IS NULL
    """,
    """
    CREATE TABLE core.sessions (
        id                      uuid PRIMARY KEY,
        token_hash              bytea NOT NULL UNIQUE CHECK (length(token_hash) = 32),
        user_id                 uuid NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
        active_organization_id  uuid REFERENCES core.organizations (id) ON DELETE SET NULL,
        mfa_verified_at         timestamptz,
        created_at              timestamptz NOT NULL DEFAULT now(),
        last_seen_at            timestamptz NOT NULL DEFAULT now(),
        idle_expires_at         timestamptz NOT NULL,
        absolute_expires_at     timestamptz NOT NULL,
        revoked_at              timestamptz,
        user_agent              text CHECK (length(user_agent) <= 300)
    )
    """,
    "CREATE INDEX sessions_user_active_idx ON core.sessions (user_id) WHERE revoked_at IS NULL",
    """
    CREATE TABLE core.password_resets (
        id          uuid PRIMARY KEY,
        user_id     uuid NOT NULL REFERENCES core.users (id) ON DELETE CASCADE,
        token_hash  bytea NOT NULL UNIQUE CHECK (length(token_hash) = 32),
        expires_at  timestamptz NOT NULL,
        used_at     timestamptz,
        created_at  timestamptz NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE core.rate_limits (
        bucket        text NOT NULL CHECK (bucket ~ '^[a-z_.]{3,60}$'),
        key_hash      bytea NOT NULL CHECK (length(key_hash) = 32),
        window_start  timestamptz NOT NULL,
        hits          integer NOT NULL,
        PRIMARY KEY (bucket, key_hash)
    )
    """,
    "CREATE INDEX rate_limits_window_idx ON core.rate_limits (window_start)",
    # Primeira tabela privada de workspace: buscas salvas por organização.
    """
    CREATE TABLE workspace.saved_searches (
        id               uuid PRIMARY KEY,
        organization_id  uuid NOT NULL,
        created_by       uuid NOT NULL,
        name             text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
        module           text NOT NULL CHECK (module ~ '^[a-z][a-z0-9_]{1,40}$'),
        filters          jsonb NOT NULL DEFAULT '{}'::jsonb
                         CHECK (jsonb_typeof(filters) = 'object'
                                AND pg_column_size(filters) <= 8192),
        created_at       timestamptz NOT NULL DEFAULT now(),
        updated_at       timestamptz NOT NULL DEFAULT now(),
        UNIQUE (organization_id, id),
        -- FK composta: o autor precisa ser membro da MESMA organização.
        FOREIGN KEY (organization_id, created_by)
            REFERENCES core.memberships (organization_id, user_id) ON DELETE CASCADE
    )
    """,
    "CREATE INDEX saved_searches_org_idx ON workspace.saved_searches "
    "(organization_id, created_at DESC, id)",
]

SEED = [
    """
    INSERT INTO core.permissions (code, description) VALUES
        ('organizacao.ler', 'Ver dados da organização ativa'),
        ('dados.ler', 'Consultar dados públicos e privados da organização'),
        ('membros.ler', 'Listar membros da organização'),
        ('membros.gerenciar', 'Alterar papel e status de membros'),
        ('convites.gerenciar', 'Criar e revogar convites'),
        ('auditoria.ler', 'Consultar trilha de auditoria da organização'),
        ('buscas.gerenciar', 'Criar e remover buscas salvas')
    """,
    """
    INSERT INTO core.role_permissions (role, permission_code)
    SELECT r.role, p.code
    FROM (VALUES
        ('admin_org', 'organizacao.ler'), ('admin_org', 'dados.ler'),
        ('admin_org', 'membros.ler'), ('admin_org', 'membros.gerenciar'),
        ('admin_org', 'convites.gerenciar'), ('admin_org', 'auditoria.ler'),
        ('admin_org', 'buscas.gerenciar'),
        ('gestor', 'organizacao.ler'), ('gestor', 'dados.ler'), ('gestor', 'membros.ler'),
        ('gestor', 'buscas.gerenciar'),
        ('analista', 'organizacao.ler'), ('analista', 'dados.ler'),
        ('analista', 'buscas.gerenciar'),
        ('controle_interno', 'organizacao.ler'), ('controle_interno', 'dados.ler'),
        ('controle_interno', 'membros.ler'), ('controle_interno', 'auditoria.ler'),
        ('controle_interno', 'buscas.gerenciar'),
        ('leitor', 'organizacao.ler'), ('leitor', 'dados.ler')
    ) AS r(role, code)
    JOIN core.permissions p ON p.code = r.code
    """,
]

CONTEXT_FUNCTIONS = [
    """
    CREATE FUNCTION core.current_user_id() RETURNS uuid
    LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
        SELECT nullif(pg_catalog.current_setting('app.user_id', true), '')::uuid
    $$
    """,
    """
    CREATE FUNCTION core.current_org_id() RETURNS uuid
    LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
        SELECT nullif(pg_catalog.current_setting('app.organization_id', true), '')::uuid
    $$
    """,
    # Papel do usuário do contexto na organização do contexto (NULL se não for membro ativo).
    f"""
    CREATE FUNCTION core.current_member_role() RETURNS text
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT m.role
          FROM core.memberships m
          JOIN core.organizations o ON o.id = m.organization_id
         WHERE m.user_id = core.current_user_id()
           AND m.organization_id = core.current_org_id()
           AND m.status = 'ativo'
           AND o.status = 'ativa'
    $$
    """,
    f"""
    CREATE FUNCTION core.current_has_permission(p_code text) RETURNS boolean
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT EXISTS (
            SELECT 1 FROM core.role_permissions rp
             WHERE rp.role = core.current_member_role() AND rp.permission_code = p_code
        )
    $$
    """,
    # Modo admin da plataforma: GUC ligado E usuário do contexto realmente é admin e ativo.
    f"""
    CREATE FUNCTION core.is_platform_admin() RETURNS boolean
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT coalesce(pg_catalog.current_setting('app.platform_admin', true), '') = 'on'
           AND EXISTS (
                SELECT 1 FROM core.users u
                 WHERE u.id = core.current_user_id()
                   AND u.is_platform_admin AND u.status = 'ativo'
           )
    $$
    """,
]

TRIGGERS = [
    # Impede que uma organização fique sem administrador ativo (serializa por organização).
    f"""
    CREATE FUNCTION core.guard_last_admin() RETURNS trigger
    LANGUAGE plpgsql {DEFINER} AS $$
    BEGIN
        IF OLD.role = 'admin_org' AND OLD.status = 'ativo' AND (
               TG_OP = 'DELETE' OR NEW.role <> 'admin_org' OR NEW.status <> 'ativo') THEN
            PERFORM 1 FROM core.organizations WHERE id = OLD.organization_id FOR UPDATE;
            IF NOT FOUND THEN
                RETURN COALESCE(NEW, OLD);  -- organização sendo excluída (cascata)
            END IF;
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
    """,
    """
    CREATE TRIGGER memberships_last_admin BEFORE UPDATE OR DELETE ON core.memberships
        FOR EACH ROW EXECUTE FUNCTION core.guard_last_admin()
    """,
]

SECURITY_FUNCTIONS = [
    # ---- login
    f"""
    CREATE FUNCTION core.auth_credentials(p_email text)
    RETURNS TABLE (user_id uuid, password_hash text, status text, locked_until timestamptz,
                   mfa_enabled boolean, is_platform_admin boolean)
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT u.id, u.password_hash, u.status, u.locked_until,
               u.mfa_enabled_at IS NOT NULL, u.is_platform_admin
          FROM core.users u
         WHERE u.email_normalized = lower(btrim(p_email))
    $$
    """,
    f"""
    CREATE FUNCTION core.register_login_result(
        p_user_id uuid, p_success boolean, p_max_failures integer, p_lock_seconds integer)
    RETURNS void LANGUAGE plpgsql {DEFINER} AS $$
    BEGIN
        IF p_success THEN
            UPDATE core.users SET failed_logins = 0, locked_until = NULL,
                   last_login_at = now(), updated_at = now()
             WHERE id = p_user_id;
        ELSE
            UPDATE core.users
               SET failed_logins = CASE WHEN failed_logins + 1 >= p_max_failures
                                        THEN 0 ELSE failed_logins + 1 END,
                   locked_until = CASE WHEN failed_logins + 1 >= p_max_failures
                                       THEN now() + make_interval(secs => p_lock_seconds)
                                       ELSE locked_until END,
                   updated_at = now()
             WHERE id = p_user_id;
        END IF;
    END
    $$
    """,
    f"""
    CREATE FUNCTION core.rehash_password(p_user_id uuid, p_old_hash text, p_new_hash text)
    RETURNS boolean LANGUAGE sql {DEFINER} AS $$
        UPDATE core.users SET password_hash = p_new_hash, updated_at = now()
         WHERE id = p_user_id AND password_hash = p_old_hash
        RETURNING true
    $$
    """,
    # ---- sessões
    f"""
    CREATE FUNCTION core.create_session(
        p_session_id uuid, p_user_id uuid, p_token_hash bytea, p_idle_seconds integer,
        p_absolute_seconds integer, p_user_agent text, p_mfa_verified boolean)
    RETURNS void LANGUAGE sql {DEFINER} AS $$
        INSERT INTO core.sessions (id, token_hash, user_id, idle_expires_at,
                                   absolute_expires_at, user_agent, mfa_verified_at)
        SELECT p_session_id, p_token_hash, u.id,
               now() + make_interval(secs => p_idle_seconds),
               now() + make_interval(secs => p_absolute_seconds),
               left(p_user_agent, 300),
               CASE WHEN p_mfa_verified THEN now() END
          FROM core.users u
         WHERE u.id = p_user_id AND u.status = 'ativo'
    $$
    """,
    f"""
    CREATE FUNCTION core.resolve_session(p_token_hash bytea, p_idle_seconds integer)
    RETURNS TABLE (session_id uuid, user_id uuid, email text, display_name text,
                   is_platform_admin boolean, mfa_enabled boolean, mfa_verified boolean,
                   active_organization_id uuid, active_role text)
    LANGUAGE plpgsql {DEFINER} AS $$
    #variable_conflict use_column
    DECLARE
        s core.sessions%ROWTYPE;
    BEGIN
        SELECT * INTO s FROM core.sessions WHERE token_hash = p_token_hash;
        IF NOT FOUND OR s.revoked_at IS NOT NULL
           OR s.idle_expires_at <= now() OR s.absolute_expires_at <= now() THEN
            RETURN;
        END IF;
        IF s.last_seen_at < now() - interval '60 seconds' THEN
            UPDATE core.sessions
               SET last_seen_at = now(),
                   idle_expires_at = least(now() + make_interval(secs => p_idle_seconds),
                                           s.absolute_expires_at)
             WHERE id = s.id;
        END IF;
        RETURN QUERY
            SELECT s.id, u.id, u.email_normalized, u.display_name, u.is_platform_admin,
                   u.mfa_enabled_at IS NOT NULL, s.mfa_verified_at IS NOT NULL,
                   m.organization_id, m.role
              FROM core.users u
              LEFT JOIN core.memberships m
                     ON m.user_id = u.id AND m.organization_id = s.active_organization_id
                    AND m.status = 'ativo'
                    AND EXISTS (SELECT 1 FROM core.organizations o
                                 WHERE o.id = m.organization_id AND o.status = 'ativa')
             WHERE u.id = s.user_id AND u.status = 'ativo';
    END
    $$
    """,
    f"""
    CREATE FUNCTION core.revoke_session(p_session_id uuid) RETURNS boolean
    LANGUAGE sql {DEFINER} AS $$
        UPDATE core.sessions SET revoked_at = now()
         WHERE id = p_session_id AND user_id = core.current_user_id() AND revoked_at IS NULL
        RETURNING true
    $$
    """,
    f"""
    CREATE FUNCTION core.set_session_organization(p_session_id uuid, p_org_id uuid)
    RETURNS text LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE
        v_role text;
    BEGIN
        SELECT m.role INTO v_role
          FROM core.sessions s
          JOIN core.memberships m ON m.user_id = s.user_id AND m.organization_id = p_org_id
                                  AND m.status = 'ativo'
          JOIN core.organizations o ON o.id = m.organization_id AND o.status = 'ativa'
         WHERE s.id = p_session_id AND s.user_id = core.current_user_id()
           AND s.revoked_at IS NULL;
        IF v_role IS NULL THEN
            RETURN NULL;
        END IF;
        UPDATE core.sessions SET active_organization_id = p_org_id WHERE id = p_session_id;
        RETURN v_role;
    END
    $$
    """,
    f"""
    CREATE FUNCTION core.mark_session_mfa_verified(p_session_id uuid) RETURNS boolean
    LANGUAGE sql {DEFINER} AS $$
        UPDATE core.sessions SET mfa_verified_at = now()
         WHERE id = p_session_id AND user_id = core.current_user_id() AND revoked_at IS NULL
        RETURNING true
    $$
    """,
    # ---- rate limit (janela fixa; chave já chega como SHA-256)
    f"""
    CREATE FUNCTION core.hit_rate_limit(
        p_bucket text, p_key_hash bytea, p_limit integer, p_window_seconds integer)
    RETURNS boolean LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE
        v_hits integer;
    BEGIN
        INSERT INTO core.rate_limits AS r (bucket, key_hash, window_start, hits)
        VALUES (p_bucket, p_key_hash, now(), 1)
        ON CONFLICT (bucket, key_hash) DO UPDATE
           SET window_start = CASE
                   WHEN r.window_start <= now() - make_interval(secs => p_window_seconds)
                   THEN now() ELSE r.window_start END,
               hits = CASE
                   WHEN r.window_start <= now() - make_interval(secs => p_window_seconds)
                   THEN 1 ELSE r.hits + 1 END
        RETURNING hits INTO v_hits;
        RETURN v_hits <= p_limit;
    END
    $$
    """,
    # ---- senha: recuperação e troca
    f"""
    CREATE FUNCTION core.create_password_reset(
        p_reset_id uuid, p_email text, p_token_hash bytea, p_ttl_seconds integer)
    RETURNS TABLE (user_id uuid, email text, display_name text)
    LANGUAGE plpgsql {DEFINER} AS $$
    #variable_conflict use_column
    DECLARE
        v_user core.users%ROWTYPE;
    BEGIN
        SELECT * INTO v_user FROM core.users
         WHERE email_normalized = lower(btrim(p_email)) AND status = 'ativo';
        IF NOT FOUND THEN
            RETURN;
        END IF;
        UPDATE core.password_resets SET used_at = now()
         WHERE user_id = v_user.id AND used_at IS NULL;
        INSERT INTO core.password_resets (id, user_id, token_hash, expires_at)
        VALUES (p_reset_id, v_user.id, p_token_hash,
                now() + make_interval(secs => p_ttl_seconds));
        RETURN QUERY SELECT v_user.id, v_user.email_normalized, v_user.display_name;
    END
    $$
    """,
    f"""
    CREATE FUNCTION core.consume_password_reset(p_token_hash bytea, p_new_hash text)
    RETURNS uuid LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE
        v_user uuid;
    BEGIN
        UPDATE core.password_resets SET used_at = now()
         WHERE token_hash = p_token_hash AND used_at IS NULL AND expires_at > now()
        RETURNING user_id INTO v_user;
        IF v_user IS NULL THEN
            RETURN NULL;
        END IF;
        UPDATE core.users
           SET password_hash = p_new_hash, password_changed_at = now(), failed_logins = 0,
               locked_until = NULL, updated_at = now()
         WHERE id = v_user AND status = 'ativo';
        IF NOT FOUND THEN
            RETURN NULL;
        END IF;
        UPDATE core.sessions SET revoked_at = now() WHERE user_id = v_user AND revoked_at IS NULL;
        RETURN v_user;
    END
    $$
    """,
    f"""
    CREATE FUNCTION core.change_own_password(
        p_current_session uuid, p_old_hash text, p_new_hash text)
    RETURNS boolean LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE
        v_user uuid := core.current_user_id();
    BEGIN
        UPDATE core.users
           SET password_hash = p_new_hash, password_changed_at = now(), updated_at = now()
         WHERE id = v_user AND password_hash = p_old_hash;
        IF NOT FOUND THEN
            RETURN false;
        END IF;
        UPDATE core.sessions SET revoked_at = now()
         WHERE user_id = v_user AND id <> p_current_session AND revoked_at IS NULL;
        RETURN true;
    END
    $$
    """,
    # ---- convites (aceite público; usuário existente precisa estar autenticado)
    f"""
    CREATE FUNCTION core.accept_invitation(
        p_token_hash bytea, p_new_user_id uuid, p_display_name text, p_password_hash text,
        p_authenticated_user uuid)
    RETURNS TABLE (result text, user_id uuid, organization_id uuid)
    LANGUAGE plpgsql {DEFINER} AS $$
    #variable_conflict use_column
    DECLARE
        inv core.invitations%ROWTYPE;
        v_user uuid;
    BEGIN
        SELECT * INTO inv FROM core.invitations WHERE token_hash = p_token_hash FOR UPDATE;
        IF NOT FOUND OR inv.accepted_at IS NOT NULL OR inv.revoked_at IS NOT NULL
           OR inv.expires_at <= now()
           OR NOT EXISTS (SELECT 1 FROM core.organizations o
                           WHERE o.id = inv.organization_id AND o.status = 'ativa') THEN
            RETURN QUERY SELECT 'invalido'::text, NULL::uuid, NULL::uuid;
            RETURN;
        END IF;

        SELECT u.id INTO v_user FROM core.users u WHERE u.email_normalized = inv.email_normalized;
        IF v_user IS NOT NULL THEN
            IF p_authenticated_user IS DISTINCT FROM v_user THEN
                RETURN QUERY SELECT 'login_necessario'::text, NULL::uuid, NULL::uuid;
                RETURN;
            END IF;
        ELSE
            IF p_password_hash IS NULL OR p_display_name IS NULL OR p_new_user_id IS NULL THEN
                RETURN QUERY SELECT 'dados_necessarios'::text, NULL::uuid, NULL::uuid;
                RETURN;
            END IF;
            INSERT INTO core.users (id, email_normalized, display_name, password_hash)
            VALUES (p_new_user_id, inv.email_normalized, btrim(p_display_name), p_password_hash);
            v_user := p_new_user_id;
        END IF;

        INSERT INTO core.memberships (organization_id, user_id, role, invited_by)
        VALUES (inv.organization_id, v_user, inv.role, inv.invited_by)
        ON CONFLICT ON CONSTRAINT memberships_pkey DO UPDATE
           SET role = EXCLUDED.role, status = 'ativo', updated_at = now();

        UPDATE core.invitations SET accepted_at = now(), accepted_by = v_user WHERE id = inv.id;
        RETURN QUERY SELECT 'ok'::text, v_user, inv.organization_id;
    END
    $$
    """,
    # ---- MFA (sempre do usuário do contexto)
    f"""
    CREATE FUNCTION core.get_own_mfa() RETURNS TABLE (secret bytea, enabled boolean)
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT u.mfa_secret_encrypted, u.mfa_enabled_at IS NOT NULL
          FROM core.users u WHERE u.id = core.current_user_id()
    $$
    """,
    f"""
    CREATE FUNCTION core.set_own_mfa_secret(p_secret bytea) RETURNS boolean
    LANGUAGE sql {DEFINER} AS $$
        UPDATE core.users SET mfa_secret_encrypted = p_secret, mfa_enabled_at = NULL,
               mfa_last_step = NULL, updated_at = now()
         WHERE id = core.current_user_id() AND mfa_enabled_at IS NULL
        RETURNING true
    $$
    """,
    f"""
    CREATE FUNCTION core.enable_own_mfa() RETURNS boolean
    LANGUAGE sql {DEFINER} AS $$
        UPDATE core.users SET mfa_enabled_at = now(), updated_at = now()
         WHERE id = core.current_user_id() AND mfa_secret_encrypted IS NOT NULL
        RETURNING true
    $$
    """,
    # Anti-replay: cada passo TOTP só pode ser usado uma vez e deve ser crescente.
    f"""
    CREATE FUNCTION core.use_own_mfa_step(p_step bigint) RETURNS boolean
    LANGUAGE sql {DEFINER} AS $$
        UPDATE core.users SET mfa_last_step = p_step
         WHERE id = core.current_user_id()
           AND (mfa_last_step IS NULL OR mfa_last_step < p_step)
        RETURNING true
    $$
    """,
    # ---- administração da plataforma
    f"""
    CREATE FUNCTION core.admin_set_user_status(p_user_id uuid, p_status text)
    RETURNS boolean LANGUAGE plpgsql {DEFINER} AS $$
    BEGIN
        IF NOT core.is_platform_admin() THEN
            RAISE EXCEPTION 'acesso negado' USING ERRCODE = 'insufficient_privilege';
        END IF;
        UPDATE core.users SET status = p_status, updated_at = now() WHERE id = p_user_id;
        IF NOT FOUND THEN
            RETURN false;
        END IF;
        IF p_status <> 'ativo' THEN
            UPDATE core.sessions SET revoked_at = now()
             WHERE user_id = p_user_id AND revoked_at IS NULL;
        END IF;
        RETURN true;
    END
    $$
    """,
    f"""
    CREATE FUNCTION core.admin_reset_mfa(p_user_id uuid) RETURNS boolean
    LANGUAGE plpgsql {DEFINER} AS $$
    BEGIN
        IF NOT core.is_platform_admin() THEN
            RAISE EXCEPTION 'acesso negado' USING ERRCODE = 'insufficient_privilege';
        END IF;
        UPDATE core.users SET mfa_secret_encrypted = NULL, mfa_enabled_at = NULL,
               mfa_last_step = NULL, updated_at = now()
         WHERE id = p_user_id;
        RETURN FOUND;
    END
    $$
    """,
]

PRIVATE_TABLES = [
    "core.organizations",
    "core.users",
    "core.memberships",
    "core.invitations",
    "core.sessions",
    "core.password_resets",
    "core.rate_limits",
    "workspace.saved_searches",
    "audit.events",
]

ME = "(SELECT core.current_user_id())"
ORG = "(SELECT core.current_org_id())"
MEMBER_ROLE = "(SELECT core.current_member_role())"
ADMIN = "(SELECT core.is_platform_admin())"

POLICIES = [
    # organizations: membros veem a própria; admin da plataforma gerencia.
    f"""CREATE POLICY org_select ON core.organizations FOR SELECT TO virtus_runtime
        USING ({ADMIN} OR EXISTS (SELECT 1 FROM core.memberships m
                                   WHERE m.organization_id = organizations.id
                                     AND m.user_id = {ME} AND m.status = 'ativo'))""",
    f"CREATE POLICY org_insert ON core.organizations FOR INSERT TO virtus_runtime "
    f"WITH CHECK ({ADMIN})",
    f"CREATE POLICY org_update ON core.organizations FOR UPDATE TO virtus_runtime "
    f"USING ({ADMIN}) WITH CHECK ({ADMIN})",
    # users: o próprio, colegas da organização ativa, ou admin da plataforma.
    f"""CREATE POLICY users_select ON core.users FOR SELECT TO virtus_runtime
        USING (id = {ME} OR {ADMIN}
               OR ({MEMBER_ROLE} IS NOT NULL AND EXISTS (
                    SELECT 1 FROM core.memberships m
                     WHERE m.user_id = users.id AND m.organization_id = {ORG})))""",
    f"CREATE POLICY users_update_self ON core.users FOR UPDATE TO virtus_runtime "
    f"USING (id = {ME}) WITH CHECK (id = {ME})",
    # memberships: próprias, da organização ativa (se membro), ou admin da plataforma.
    f"""CREATE POLICY memberships_select ON core.memberships FOR SELECT TO virtus_runtime
        USING (user_id = {ME} OR {ADMIN}
               OR (organization_id = {ORG} AND {MEMBER_ROLE} IS NOT NULL))""",
    f"""CREATE POLICY memberships_manage ON core.memberships FOR UPDATE TO virtus_runtime
        USING (organization_id = {ORG}
               AND (SELECT core.current_has_permission('membros.gerenciar')))
        WITH CHECK (organization_id = {ORG}
               AND (SELECT core.current_has_permission('membros.gerenciar')))""",
    f"""CREATE POLICY memberships_insert_admin ON core.memberships FOR INSERT TO virtus_runtime
        WITH CHECK ({ADMIN})""",
    # invitations: administradores da organização ativa.
    f"""CREATE POLICY invitations_rw ON core.invitations FOR ALL TO virtus_runtime
        USING (organization_id = {ORG}
               AND (SELECT core.current_has_permission('convites.gerenciar')))
        WITH CHECK (organization_id = {ORG} AND invited_by = {ME}
               AND (SELECT core.current_has_permission('convites.gerenciar')))""",
    # Admin da plataforma convida o primeiro administrador de uma organização nova.
    f"""CREATE POLICY invitations_platform_admin ON core.invitations FOR ALL TO virtus_runtime
        USING ({ADMIN}) WITH CHECK ({ADMIN} AND invited_by = {ME})""",
    # saved_searches: leitura por qualquer membro ativo; escrita conforme permissão.
    f"""CREATE POLICY saved_searches_select ON workspace.saved_searches FOR SELECT TO virtus_runtime
        USING (organization_id = {ORG} AND {MEMBER_ROLE} IS NOT NULL)""",
    f"""CREATE POLICY saved_searches_insert ON workspace.saved_searches FOR INSERT TO virtus_runtime
        WITH CHECK (organization_id = {ORG} AND created_by = {ME}
                    AND (SELECT core.current_has_permission('buscas.gerenciar')))""",
    f"""CREATE POLICY saved_searches_modify ON workspace.saved_searches FOR UPDATE TO virtus_runtime
        USING (organization_id = {ORG} AND (created_by = {ME} OR {MEMBER_ROLE} = 'admin_org')
               AND (SELECT core.current_has_permission('buscas.gerenciar')))
        WITH CHECK (organization_id = {ORG})""",
    f"""CREATE POLICY saved_searches_delete ON workspace.saved_searches FOR DELETE TO virtus_runtime
        USING (organization_id = {ORG} AND (created_by = {ME} OR {MEMBER_ROLE} = 'admin_org')
               AND (SELECT core.current_has_permission('buscas.gerenciar')))""",
    # audit.events: leitura por quem tem auditoria.ler na organização ativa (ou admin global).
    f"""CREATE POLICY events_select ON audit.events FOR SELECT TO virtus_runtime
        USING ({ADMIN} OR (organization_id = {ORG}
                            AND (SELECT core.current_has_permission('auditoria.ler'))))""",
    f"""CREATE POLICY events_insert ON audit.events FOR INSERT TO virtus_runtime
        WITH CHECK ((organization_id IS NULL OR organization_id = {ORG})
                    AND (actor_user_id IS NULL OR actor_user_id = {ME}))""",
    "CREATE POLICY events_insert_ingestion ON audit.events FOR INSERT TO virtus_ingestion "
    "WITH CHECK (organization_id IS NULL)",
]

GRANTS = [
    "GRANT SELECT, INSERT ON core.organizations TO virtus_runtime",
    "GRANT UPDATE (name, type, cnpj, municipality_code_ibge, status, updated_at) "
    "ON core.organizations TO virtus_runtime",
    # Sem password_hash, segredo MFA, contadores de bloqueio: só via funções DEFINER.
    "GRANT SELECT (id, email_normalized, display_name, status, is_platform_admin, "
    "mfa_enabled_at, last_login_at, created_at, updated_at) ON core.users TO virtus_runtime",
    "GRANT UPDATE (display_name, updated_at) ON core.users TO virtus_runtime",
    "GRANT SELECT, INSERT ON core.memberships TO virtus_runtime",
    "GRANT UPDATE (role, status, updated_at) ON core.memberships TO virtus_runtime",
    "GRANT SELECT ON core.permissions, core.role_permissions TO virtus_runtime",
    "GRANT SELECT (id, organization_id, email_normalized, role, invited_by, expires_at, "
    "accepted_at, accepted_by, revoked_at, created_at) ON core.invitations TO virtus_runtime",
    "GRANT INSERT ON core.invitations TO virtus_runtime",
    "GRANT UPDATE (revoked_at) ON core.invitations TO virtus_runtime",
    "GRANT SELECT, INSERT, DELETE ON workspace.saved_searches TO virtus_runtime",
    "GRANT UPDATE (name, filters, updated_at) ON workspace.saved_searches TO virtus_runtime",
]

FUNCTION_SIGNATURES = [
    "core.current_user_id()",
    "core.current_org_id()",
    "core.current_member_role()",
    "core.current_has_permission(text)",
    "core.is_platform_admin()",
    "core.auth_credentials(text)",
    "core.register_login_result(uuid, boolean, integer, integer)",
    "core.rehash_password(uuid, text, text)",
    "core.create_session(uuid, uuid, bytea, integer, integer, text, boolean)",
    "core.resolve_session(bytea, integer)",
    "core.revoke_session(uuid)",
    "core.set_session_organization(uuid, uuid)",
    "core.mark_session_mfa_verified(uuid)",
    "core.hit_rate_limit(text, bytea, integer, integer)",
    "core.create_password_reset(uuid, text, bytea, integer)",
    "core.consume_password_reset(bytea, text)",
    "core.change_own_password(uuid, text, text)",
    "core.accept_invitation(bytea, uuid, text, text, uuid)",
    "core.get_own_mfa()",
    "core.set_own_mfa_secret(bytea)",
    "core.enable_own_mfa()",
    "core.use_own_mfa_step(bigint)",
    "core.admin_set_user_status(uuid, text)",
    "core.admin_reset_mfa(uuid)",
]


def upgrade() -> None:
    statements = [*TABLES, *SEED, *CONTEXT_FUNCTIONS, *TRIGGERS, *SECURITY_FUNCTIONS]
    for table in PRIVATE_TABLES:
        statements += [
            f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY",
            f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY",
            f"CREATE POLICY owner_all ON {table} TO virtus_owner USING (true) WITH CHECK (true)",
        ]
    statements += POLICIES + GRANTS
    for signature in FUNCTION_SIGNATURES:
        statements += [
            f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC",
            f"GRANT EXECUTE ON FUNCTION {signature} TO virtus_runtime",
        ]
    statements += [
        "REVOKE ALL ON FUNCTION core.guard_last_admin() FROM PUBLIC",
    ]
    for stmt in statements:
        op.execute(stmt)


def downgrade() -> None:
    for stmt in [
        "DROP POLICY IF EXISTS events_select ON audit.events",
        "DROP POLICY IF EXISTS events_insert ON audit.events",
        "DROP POLICY IF EXISTS events_insert_ingestion ON audit.events",
        "DROP POLICY IF EXISTS owner_all ON audit.events",
        "ALTER TABLE audit.events NO FORCE ROW LEVEL SECURITY",
        "ALTER TABLE audit.events DISABLE ROW LEVEL SECURITY",
        "DROP TABLE IF EXISTS workspace.saved_searches",
        "DROP TABLE IF EXISTS core.rate_limits, core.password_resets, core.sessions, "
        "core.invitations, core.role_permissions, core.permissions, core.memberships, "
        "core.users, core.organizations CASCADE",
        *(f"DROP FUNCTION IF EXISTS {sig}" for sig in reversed(FUNCTION_SIGNATURES)),
        "DROP FUNCTION IF EXISTS core.guard_last_admin()",
    ]:
        op.execute(stmt)
