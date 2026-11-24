"""Agendador periódico com instância única garantida por advisory lock do PostgreSQL."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import Connection, text

# Chave estável do advisory lock do scheduler (int8 arbitrário, documentado em DADOS.md).
SCHEDULER_LOCK_KEY = 7_311_002_001


@dataclass(frozen=True, slots=True)
class Schedule:
    name: str
    every: timedelta
    enqueue: Callable[[Connection], object]


def try_become_leader(conn: Connection) -> bool:
    """Tenta assumir a liderança (lock de sessão; liberado ao fechar a conexão)."""
    return bool(
        conn.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": SCHEDULER_LOCK_KEY}).scalar()
    )


def tick(conn: Connection, schedules: list[Schedule]) -> list[str]:
    """Executa os agendamentos vencidos. Retorna os nomes disparados."""
    fired: list[str] = []
    for schedule in schedules:
        due = conn.execute(
            text(
                """
                INSERT INTO ingestion.schedules (name, last_run_at, updated_at)
                VALUES (:name, now(), now())
                ON CONFLICT (name) DO UPDATE
                   SET last_run_at = now(), updated_at = now()
                 WHERE ingestion.schedules.last_run_at IS NULL
                    OR ingestion.schedules.last_run_at
                       <= now() - make_interval(secs => :every)
                RETURNING name
                """
            ),
            {"name": schedule.name, "every": schedule.every.total_seconds()},
        ).first()
        if due is not None:
            schedule.enqueue(conn)
            fired.append(schedule.name)
    return fired
