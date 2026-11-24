"""e-mail transacional por fila no banco (P13)

Revision ID: 0022
Revises: 0021
Create Date: 2026-11-24

Convites e redefinições de senha deixam de ser enviados dentro da requisição: a mensagem entra
em `core.mail_outbox` na MESMA transação do convite/redefinição (atômico) e:
1. a API tenta enviar logo depois de responder (tarefa em segundo plano);
2. o que falhar (SMTP fora do ar etc.) o worker reenvia a cada minuto, com backoff exponencial,
   até 8 tentativas.
O conteúdo (destinatário, assunto, corpo com o link de uso único) fica CIFRADO (AES-256-GCM com
chave derivada do SESSION_SECRET, AAD = id) e é APAGADO ao concluir (enviado ou falha
definitiva). O runtime só insere; reserva e conclusão passam por funções SECURITY DEFINER com
lease e fencing (dono da reserva), usadas pela API e pelo worker.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0022"
down_revision: str | None = "0021"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEFINER = "SECURITY DEFINER SET search_path = pg_catalog, pg_temp"
MAX_TENTATIVAS = 8
FUNCOES = (
    "ingestion.email_reservar(uuid, uuid[], integer, integer)",
    "ingestion.email_concluir(uuid, uuid, boolean, text, boolean)",
    "ingestion.email_limpeza()",
)

UPGRADE = [
    f"""
    CREATE TABLE core.mail_outbox (
        id               uuid PRIMARY KEY,
        purpose          text NOT NULL CHECK (purpose IN ('convite', 'redefinicao_senha')),
        payload          bytea CHECK (payload IS NULL OR length(payload) BETWEEN 29 AND 65536),
        status           text NOT NULL DEFAULT 'pendente'
                         CHECK (status IN ('pendente', 'enviado', 'falha')),
        attempts         integer NOT NULL DEFAULT 0
                         CHECK (attempts BETWEEN 0 AND {MAX_TENTATIVAS}),
        next_attempt_at  timestamptz NOT NULL DEFAULT now(),
        lease_owner      uuid,
        lease_until      timestamptz,
        last_error       text CHECK (length(last_error) <= 200),
        created_at       timestamptz NOT NULL DEFAULT now(),
        sent_at          timestamptz,
        CHECK (status = 'pendente' OR payload IS NULL),
        CHECK (status <> 'pendente' OR payload IS NOT NULL)
    )
    """,
    "CREATE INDEX mail_outbox_pendente_idx ON core.mail_outbox (next_attempt_at) "
    "WHERE status = 'pendente'",
    "ALTER TABLE core.mail_outbox ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE core.mail_outbox FORCE ROW LEVEL SECURITY",
    "CREATE POLICY owner_all ON core.mail_outbox TO virtus_owner USING (true) WITH CHECK (true)",
    "CREATE POLICY mail_outbox_insert ON core.mail_outbox FOR INSERT TO virtus_runtime "
    "WITH CHECK (status = 'pendente' AND attempts = 0)",
    "GRANT INSERT (id, purpose, payload) ON core.mail_outbox TO virtus_runtime",
    f"""
    CREATE FUNCTION ingestion.email_reservar(p_dono uuid, p_ids uuid[], p_limite integer,
                                             p_lease_s integer)
    RETURNS TABLE (id uuid, payload bytea, attempts integer)
    LANGUAGE plpgsql {DEFINER} AS $$
    #variable_conflict use_column
    BEGIN
        RETURN QUERY
        UPDATE core.mail_outbox m
           SET lease_owner = p_dono, lease_until = now() + make_interval(secs => p_lease_s),
               attempts = m.attempts + 1
         WHERE m.id IN (
                SELECT o.id FROM core.mail_outbox o
                 WHERE o.status = 'pendente' AND o.next_attempt_at <= now()
                   AND (o.lease_until IS NULL OR o.lease_until < now())
                   AND o.attempts < {MAX_TENTATIVAS}
                   AND (p_ids IS NULL OR o.id = ANY(p_ids))
                 ORDER BY o.next_attempt_at
                 LIMIT p_limite
                 FOR UPDATE SKIP LOCKED)
        RETURNING m.id, m.payload, m.attempts;
    END
    $$
    """,
    f"""
    CREATE FUNCTION ingestion.email_concluir(p_id uuid, p_dono uuid, p_ok boolean, p_erro text,
                                             p_definitivo boolean)
    RETURNS boolean
    LANGUAGE sql {DEFINER} AS $$
        UPDATE core.mail_outbox
           SET status = CASE WHEN p_ok THEN 'enviado'
                             WHEN p_definitivo OR attempts >= {MAX_TENTATIVAS} THEN 'falha'
                             ELSE 'pendente' END,
               payload = CASE WHEN p_ok OR p_definitivo OR attempts >= {MAX_TENTATIVAS}
                              THEN NULL ELSE payload END,
               sent_at = CASE WHEN p_ok THEN now() END,
               last_error = CASE WHEN p_ok THEN NULL ELSE left(p_erro, 200) END,
               next_attempt_at = CASE WHEN p_ok THEN next_attempt_at
                   ELSE now() + make_interval(secs => least(3600, 30 * (2 ^ attempts)::int)) END,
               lease_owner = NULL, lease_until = NULL
         WHERE id = p_id AND lease_owner = p_dono AND status = 'pendente'
        RETURNING true
    $$
    """,
    f"""
    CREATE FUNCTION ingestion.email_limpeza() RETURNS integer
    LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE v int;
    BEGIN
        DELETE FROM core.mail_outbox
         WHERE status IN ('enviado', 'falha') AND created_at < now() - interval '30 days';
        GET DIAGNOSTICS v = ROW_COUNT;
        RETURN v;
    END
    $$
    """,
    f"REVOKE ALL ON FUNCTION {', '.join(FUNCOES)} FROM PUBLIC",
    f"GRANT EXECUTE ON FUNCTION {', '.join(FUNCOES[:2])} TO virtus_runtime, virtus_ingestion",
    f"GRANT EXECUTE ON FUNCTION {FUNCOES[2]} TO virtus_ingestion",
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION IF EXISTS {', '.join(FUNCOES)}")
    op.execute("DROP TABLE IF EXISTS core.mail_outbox")
