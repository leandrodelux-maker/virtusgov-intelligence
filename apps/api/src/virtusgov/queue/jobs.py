"""Fila persistente em PostgreSQL (ingestion.jobs).

Garantias: reivindicação exclusiva via FOR UPDATE SKIP LOCKED; lease com expiração
(worker que morre devolve o job à fila); fencing por `locked_by` em complete/fail;
deduplicação de jobs ativos por `dedupe_key`; backoff exponencial com jitter; dead letter
após `max_attempts`. As funções não fazem commit: o chamador controla a transação.
"""

import json
import random
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, Literal

from sqlalchemy import Connection, text

from virtusgov.ids import new_id
from virtusgov.logging import redact

MAX_ERROR_LEN = 2000


@dataclass(frozen=True, slots=True)
class Job:
    id: uuid.UUID
    type: str
    payload: dict[str, Any]
    attempts: int
    max_attempts: int
    locked_by: str


def backoff_seconds(
    attempt: int,
    *,
    base: float = 30.0,
    cap: float = 3600.0,
    rng: random.Random | None = None,
) -> float:
    """Atraso antes da próxima tentativa: min(cap, base·2^(attempt-1)) com jitter em [50%, 100%]."""
    if attempt < 1:
        raise ValueError("attempt deve ser >= 1")
    ceiling = min(cap, base * 2.0 ** (attempt - 1))
    jitter = (rng or random.SystemRandom()).uniform(0.5, 1.0)
    return ceiling * jitter


def sanitize_error(error: str) -> str:
    """Remove quebras de linha de controle e trunca a mensagem de erro persistida."""
    cleaned = "".join(ch if ch.isprintable() else " " for ch in error)
    return cleaned[:MAX_ERROR_LEN]


def enqueue(
    conn: Connection,
    type: str,
    payload: dict[str, Any] | None = None,
    *,
    dedupe_key: str | None = None,
    run_after: datetime | None = None,
    max_attempts: int = 5,
    source_id: uuid.UUID | None = None,
) -> uuid.UUID | None:
    """Enfileira um job. Retorna None se já houver job ativo com o mesmo dedupe_key.

    Payloads não podem conter segredos (DADOS.md): chaves sensíveis geram ValueError.
    """
    payload = payload or {}
    if redact(payload) != payload:
        raise ValueError("payload de job contém chave sensível; segredos não vão para a fila")
    row = conn.execute(
        text(
            """
            INSERT INTO ingestion.jobs
                (id, type, payload, dedupe_key, run_after, max_attempts, source_id)
            VALUES (:id, :type, CAST(:payload AS jsonb), :dedupe_key,
                    COALESCE(:run_after, now()), :max_attempts, :source_id)
            ON CONFLICT (dedupe_key)
                WHERE dedupe_key IS NOT NULL AND status IN ('queued', 'running')
            DO NOTHING
            RETURNING id
            """
        ),
        {
            "id": new_id(),
            "type": type,
            "payload": json.dumps(payload),
            "dedupe_key": dedupe_key,
            "run_after": run_after,
            "max_attempts": max_attempts,
            "source_id": source_id,
        },
    ).first()
    return row[0] if row else None


def claim(
    conn: Connection,
    worker_id: str,
    *,
    lease: timedelta = timedelta(minutes=5),
    types: list[str] | None = None,
) -> Job | None:
    """Reivindica o próximo job pronto (ou com lease expirado e tentativas restantes)."""
    row = conn.execute(
        text(
            """
            WITH next AS (
                SELECT id FROM ingestion.jobs
                WHERE (
                        (status = 'queued' AND run_after <= now())
                     OR (status = 'running' AND lease_until < now() AND attempts < max_attempts)
                      )
                  AND (CAST(:types AS text[]) IS NULL OR type = ANY(CAST(:types AS text[])))
                ORDER BY run_after, id
                FOR UPDATE SKIP LOCKED
                LIMIT 1
            )
            UPDATE ingestion.jobs AS j
               SET status = 'running',
                   locked_by = :worker_id,
                   lease_until = now() + make_interval(secs => :lease_seconds),
                   attempts = j.attempts + 1,
                   updated_at = now()
              FROM next
             WHERE j.id = next.id
            RETURNING j.id, j.type, j.payload, j.attempts, j.max_attempts, j.locked_by
            """
        ),
        {
            "worker_id": worker_id,
            "lease_seconds": lease.total_seconds(),
            "types": types,
        },
    ).first()
    if row is None:
        return None
    return Job(
        id=row.id,
        type=row.type,
        payload=dict(row.payload),
        attempts=row.attempts,
        max_attempts=row.max_attempts,
        locked_by=row.locked_by,
    )


def complete(conn: Connection, job_id: uuid.UUID, worker_id: str) -> bool:
    """Marca como concluído se ainda pertencer a este worker (fencing)."""
    result = conn.execute(
        text(
            """
            UPDATE ingestion.jobs
               SET status = 'succeeded', finished_at = now(), lease_until = NULL,
                   last_error = NULL, updated_at = now()
             WHERE id = :id AND status = 'running' AND locked_by = :worker_id
            """
        ),
        {"id": job_id, "worker_id": worker_id},
    )
    return result.rowcount == 1


def fail(
    conn: Connection,
    job_id: uuid.UUID,
    worker_id: str,
    error: str,
    *,
    rng: random.Random | None = None,
) -> Literal["retry", "dead", "lost"]:
    """Registra falha: reagenda com backoff ou envia para dead letter."""
    row = conn.execute(
        text(
            """
            SELECT attempts, max_attempts FROM ingestion.jobs
             WHERE id = :id AND status = 'running' AND locked_by = :worker_id
             FOR UPDATE
            """
        ),
        {"id": job_id, "worker_id": worker_id},
    ).first()
    if row is None:
        return "lost"

    message = sanitize_error(error)
    if row.attempts >= row.max_attempts:
        _bury(conn, job_id, message)
        return "dead"

    conn.execute(
        text(
            """
            UPDATE ingestion.jobs
               SET status = 'queued', lease_until = NULL, locked_by = NULL,
                   last_error = :error, updated_at = now(),
                   run_after = now() + make_interval(secs => :delay)
             WHERE id = :id
            """
        ),
        {"id": job_id, "error": message, "delay": backoff_seconds(row.attempts, rng=rng)},
    )
    return "retry"


def reap_expired(conn: Connection) -> int:
    """Envia para dead letter jobs com lease expirado e sem tentativas restantes."""
    rows = conn.execute(
        text(
            """
            SELECT id FROM ingestion.jobs
             WHERE status = 'running' AND lease_until < now() AND attempts >= max_attempts
             FOR UPDATE SKIP LOCKED
            """
        )
    ).all()
    for row in rows:
        _bury(conn, row.id, "lease expirado sem tentativas restantes")
    return len(rows)


def _bury(conn: Connection, job_id: uuid.UUID, message: str) -> None:
    conn.execute(
        text(
            """
            WITH dead AS (
                UPDATE ingestion.jobs
                   SET status = 'dead', finished_at = now(), lease_until = NULL,
                       last_error = :error, updated_at = now()
                 WHERE id = :id
                RETURNING id, type, payload, attempts
            )
            INSERT INTO ingestion.dead_letters (id, job_id, type, payload, attempts, last_error)
            SELECT :dl_id, id, type, payload, attempts, :error FROM dead
            """
        ),
        {"id": job_id, "error": message, "dl_id": new_id()},
    )


def extend_lease(conn: Connection, job_id: uuid.UUID, worker_id: str, lease: timedelta) -> bool:
    """Renova o lease de um job em execução (heartbeat). False = o job não é mais deste worker."""
    result = conn.execute(
        text(
            """
            UPDATE ingestion.jobs
               SET lease_until = now() + make_interval(secs => :lease), updated_at = now()
             WHERE id = :id AND status = 'running' AND locked_by = :worker_id
            """
        ),
        {"id": job_id, "worker_id": worker_id, "lease": lease.total_seconds()},
    )
    return result.rowcount == 1
