"""fundação: schemas, fila de jobs, dead letters, agendamentos e auditoria

Revision ID: 0001
Revises:
Create Date: 2026-11-24
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SCHEMAS = ("core", "public_data", "workspace", "ingestion", "audit")

UPGRADE = [
    *(f"CREATE SCHEMA {s}" for s in SCHEMAS),
    *(f"REVOKE ALL ON SCHEMA {s} FROM PUBLIC" for s in SCHEMAS),
    # ---------------------------------------------------------------- fila de jobs
    """
    CREATE TABLE ingestion.jobs (
        id            uuid PRIMARY KEY,
        type          text NOT NULL CHECK (type ~ '^[a-z][a-z0-9_.]{2,79}$'),
        source_id     uuid,
        payload       jsonb NOT NULL DEFAULT '{}'::jsonb
                      CHECK (jsonb_typeof(payload) = 'object'),
        status        text NOT NULL DEFAULT 'queued'
                      CHECK (status IN ('queued', 'running', 'succeeded', 'dead', 'cancelled')),
        run_after     timestamptz NOT NULL DEFAULT now(),
        lease_until   timestamptz,
        locked_by     text,
        attempts      integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        max_attempts  integer NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 50),
        dedupe_key    text CHECK (length(dedupe_key) <= 200),
        last_error    text CHECK (length(last_error) <= 2000),
        created_at    timestamptz NOT NULL DEFAULT now(),
        updated_at    timestamptz NOT NULL DEFAULT now(),
        finished_at   timestamptz,
        CONSTRAINT jobs_running_has_lease
            CHECK (status <> 'running' OR (lease_until IS NOT NULL AND locked_by IS NOT NULL))
    )
    """,
    # Um job ativo por dedupe_key; concluídos não bloqueiam nova execução.
    """
    CREATE UNIQUE INDEX jobs_dedupe_active_uq ON ingestion.jobs (dedupe_key)
        WHERE dedupe_key IS NOT NULL AND status IN ('queued', 'running')
    """,
    "CREATE INDEX jobs_ready_idx ON ingestion.jobs (run_after, id) WHERE status = 'queued'",
    "CREATE INDEX jobs_lease_idx ON ingestion.jobs (lease_until) WHERE status = 'running'",
    "CREATE INDEX jobs_type_created_idx ON ingestion.jobs (type, created_at DESC)",
    """
    CREATE TABLE ingestion.dead_letters (
        id          uuid PRIMARY KEY,
        job_id      uuid NOT NULL REFERENCES ingestion.jobs (id) ON DELETE CASCADE,
        type        text NOT NULL,
        payload     jsonb NOT NULL,
        attempts    integer NOT NULL,
        last_error  text,
        failed_at   timestamptz NOT NULL DEFAULT now()
    )
    """,
    "CREATE INDEX dead_letters_failed_idx ON ingestion.dead_letters (failed_at DESC)",
    """
    CREATE TABLE ingestion.schedules (
        name         text PRIMARY KEY CHECK (name ~ '^[a-z][a-z0-9_.]{2,79}$'),
        last_run_at  timestamptz,
        updated_at   timestamptz NOT NULL DEFAULT now()
    )
    """,
    # ---------------------------------------------------------------- auditoria
    """
    CREATE TABLE audit.events (
        id               uuid PRIMARY KEY,
        occurred_at      timestamptz NOT NULL DEFAULT now(),
        actor_user_id    uuid,
        organization_id  uuid,
        action           text NOT NULL CHECK (length(action) BETWEEN 3 AND 120),
        object_type      text CHECK (length(object_type) <= 120),
        object_id        text CHECK (length(object_id) <= 200),
        request_id       text CHECK (length(request_id) <= 64),
        metadata         jsonb NOT NULL DEFAULT '{}'::jsonb
                         CHECK (jsonb_typeof(metadata) = 'object')
    )
    """,
    "CREATE INDEX events_org_time_idx ON audit.events (organization_id, occurred_at DESC)",
    "CREATE INDEX events_actor_time_idx ON audit.events (actor_user_id, occurred_at DESC)",
    # Trilha append-only mesmo para quem tiver UPDATE/DELETE por engano.
    """
    CREATE FUNCTION audit.reject_mutation() RETURNS trigger
    LANGUAGE plpgsql SET search_path = pg_catalog AS $fn$
    BEGIN
        RAISE EXCEPTION 'audit.events é append-only' USING ERRCODE = 'insufficient_privilege';
    END
    $fn$
    """,
    """
    CREATE TRIGGER events_append_only BEFORE UPDATE OR DELETE ON audit.events
        FOR EACH ROW EXECUTE FUNCTION audit.reject_mutation()
    """,
    "CREATE TRIGGER events_no_truncate BEFORE TRUNCATE ON audit.events "
    "FOR EACH STATEMENT EXECUTE FUNCTION audit.reject_mutation()",
    # ---------------------------------------------------------------- privilégios
    "GRANT USAGE ON SCHEMA core, public_data, workspace, ingestion, audit TO virtus_runtime",
    "GRANT USAGE ON SCHEMA public_data, ingestion, audit TO virtus_ingestion",
    "GRANT USAGE ON SCHEMA core, public_data, workspace, ingestion, audit, app_meta "
    "TO virtus_backup",
    # runtime: consulta status da fila e enfileira reprocessamentos autorizados.
    "GRANT SELECT, INSERT ON ingestion.jobs TO virtus_runtime",
    "GRANT SELECT ON ingestion.dead_letters, ingestion.schedules TO virtus_runtime",
    "GRANT SELECT, INSERT, UPDATE ON ingestion.jobs TO virtus_ingestion",
    "GRANT SELECT, INSERT ON ingestion.dead_letters TO virtus_ingestion",
    "GRANT SELECT, INSERT, UPDATE ON ingestion.schedules TO virtus_ingestion",
    "GRANT SELECT, INSERT ON audit.events TO virtus_runtime",
    "GRANT INSERT ON audit.events TO virtus_ingestion",
]

DOWNGRADE = [
    *(f"DROP SCHEMA IF EXISTS {s} CASCADE" for s in reversed(SCHEMAS)),
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    for stmt in DOWNGRADE:
        op.execute(stmt)
