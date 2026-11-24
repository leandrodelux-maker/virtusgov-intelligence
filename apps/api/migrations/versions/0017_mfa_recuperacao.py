"""códigos de recuperação do MFA (P11)

Revision ID: 0017
Revises: 0016
Create Date: 2026-11-24

Dez códigos de uso único por usuário, gerados pela aplicação e guardados SÓ como HMAC-SHA256
(chave derivada da MFA_ENCRYPTION_KEY): um vazamento só do banco não permite testar códigos.
O papel runtime não lê a tabela; tudo passa por funções SECURITY DEFINER restritas ao usuário
do contexto. A redefinição de MFA pelo admin da plataforma apaga os códigos.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0017"
down_revision: str | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEFINER = "SECURITY DEFINER SET search_path = pg_catalog, pg_temp"

RESET_ANTIGO = f"""
CREATE OR REPLACE FUNCTION core.admin_reset_mfa(p_user_id uuid) RETURNS boolean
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
"""

UPGRADE = [
    """
    CREATE TABLE core.mfa_recovery_codes (
        user_id     uuid NOT NULL REFERENCES core.users(id) ON DELETE CASCADE,
        code_hash   bytea NOT NULL CHECK (length(code_hash) = 32),
        created_at  timestamptz NOT NULL DEFAULT now(),
        used_at     timestamptz,
        PRIMARY KEY (user_id, code_hash)
    )
    """,
    "ALTER TABLE core.mfa_recovery_codes ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE core.mfa_recovery_codes FORCE ROW LEVEL SECURITY",
    # Só o dono (funções SECURITY DEFINER) acessa; o runtime não tem grant nem política.
    "CREATE POLICY owner_all ON core.mfa_recovery_codes TO virtus_owner "
    "USING (true) WITH CHECK (true)",
    # Substitui o conjunto inteiro (gerar de novo invalida os anteriores). Só com MFA ativo.
    f"""
    CREATE FUNCTION core.set_own_recovery_codes(p_hashes bytea[]) RETURNS integer
    LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE v_user uuid := core.current_user_id();
    BEGIN
        IF v_user IS NULL OR NOT EXISTS (
            SELECT 1 FROM core.users WHERE id = v_user AND mfa_enabled_at IS NOT NULL
        ) THEN
            RETURN 0;
        END IF;
        IF cardinality(p_hashes) NOT BETWEEN 1 AND 20 THEN
            RAISE EXCEPTION 'quantidade de códigos inválida' USING ERRCODE = '22023';
        END IF;
        DELETE FROM core.mfa_recovery_codes WHERE user_id = v_user;
        INSERT INTO core.mfa_recovery_codes (user_id, code_hash)
        SELECT v_user, h FROM unnest(p_hashes) AS h;
        RETURN cardinality(p_hashes);
    END
    $$
    """,
    # Consome um código (uso único). Retorna true só se existia e não tinha sido usado.
    f"""
    CREATE FUNCTION core.use_own_recovery_code(p_hash bytea) RETURNS boolean
    LANGUAGE sql {DEFINER} AS $$
        UPDATE core.mfa_recovery_codes SET used_at = now()
         WHERE user_id = core.current_user_id() AND code_hash = p_hash AND used_at IS NULL
        RETURNING true
    $$
    """,
    f"""
    CREATE FUNCTION core.own_recovery_codes_status()
    RETURNS TABLE (restantes integer, gerados_em timestamptz)
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT count(*) FILTER (WHERE used_at IS NULL)::integer, max(created_at)
          FROM core.mfa_recovery_codes WHERE user_id = core.current_user_id()
    $$
    """,
    RESET_ANTIGO.replace(
        "RETURN FOUND;",
        "IF NOT FOUND THEN RETURN false; END IF;\n"
        "    DELETE FROM core.mfa_recovery_codes WHERE user_id = p_user_id;\n"
        "    RETURN true;",
    ),
    "REVOKE ALL ON FUNCTION core.set_own_recovery_codes(bytea[]), "
    "core.use_own_recovery_code(bytea), core.own_recovery_codes_status() FROM PUBLIC",
    "GRANT EXECUTE ON FUNCTION core.set_own_recovery_codes(bytea[]), "
    "core.use_own_recovery_code(bytea), core.own_recovery_codes_status() TO virtus_runtime",
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    op.execute(RESET_ANTIGO)
    op.execute(
        "DROP FUNCTION IF EXISTS core.set_own_recovery_codes(bytea[]), "
        "core.use_own_recovery_code(bytea), core.own_recovery_codes_status()"
    )
    op.execute("DROP TABLE IF EXISTS core.mfa_recovery_codes")
