"""Worker de sincronização: `python -m virtusgov.worker`.

Usa INGESTION_DATABASE_URL (papel virtus_ingestion). O handler recebe um JobContext com o
engine (abre as próprias transações, podendo confirmar progresso parcial) e `heartbeat()`
para renovar o lease em jobs longos. Encerramento gracioso em SIGTERM/SIGINT.
"""

import os
import signal
import socket
import tempfile
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path
from types import FrameType

from sqlalchemy import Connection, Engine

from virtusgov.db.engine import make_engine
from virtusgov.logging import configure_logging, get_logger
from virtusgov.queue import jobs, scheduler

LEASE = timedelta(minutes=5)


@dataclass(frozen=True, slots=True)
class JobContext:
    engine: Engine
    job: jobs.Job
    worker_id: str

    def heartbeat(self) -> None:
        """Renova o lease; levanta LeasePerdido se outro worker assumiu o job."""
        with self.engine.begin() as conn:
            if not jobs.extend_lease(conn, self.job.id, self.worker_id, LEASE):
                raise LeasePerdido(f"lease do job {self.job.id} perdido")


class LeasePerdido(RuntimeError):
    pass


Handler = Callable[[JobContext], None]
HANDLERS: dict[str, Handler] = {}
SCHEDULES: list[scheduler.Schedule] = []

log = get_logger("virtusgov.worker")


def register(job_type: str) -> Callable[[Handler], Handler]:
    def decorator(fn: Handler) -> Handler:
        HANDLERS[job_type] = fn
        return fn

    return decorator


class Worker:
    def __init__(self, engine: Engine, *, poll_seconds: float = 2.0) -> None:
        self.engine = engine
        self.poll_seconds = poll_seconds
        self.worker_id = f"{socket.gethostname()}:{os.getpid()}"
        self._stop = False
        self._leader_conn: Connection | None = None

    def stop(self, *_: object) -> None:
        self._stop = True

    def run_once(self) -> bool:
        """Processa no máximo um job. Retorna True se processou algum.

        Só reivindica tipos com handler registrado: sem handlers, não consome a fila
        (evita gastar tentativas de jobs que outro worker saberia processar).
        """
        if not HANDLERS:
            return False
        types = list(HANDLERS)
        with self.engine.begin() as conn:
            jobs.reap_expired(conn)
            job = jobs.claim(conn, self.worker_id, lease=LEASE, types=types)
        if job is None:
            return False

        handler = HANDLERS.get(job.type)
        try:
            if handler is None:
                raise LookupError(f"sem handler para o tipo {job.type}")
            handler(JobContext(engine=self.engine, job=job, worker_id=self.worker_id))
            with self.engine.begin() as conn:
                jobs.complete(conn, job.id, self.worker_id)
            log.info("job_concluido", job_id=str(job.id), job_type=job.type)
        except Exception as exc:  # noqa: BLE001 — falha do handler vira retry/dead letter
            with self.engine.begin() as conn:
                outcome = jobs.fail(conn, job.id, self.worker_id, f"{type(exc).__name__}: {exc}")
            log.warning("job_falhou", job_id=str(job.id), job_type=job.type, outcome=outcome)
        return True

    def _scheduler_tick(self) -> None:
        if not SCHEDULES:
            return
        if self._leader_conn is None:
            conn = self.engine.connect()
            if scheduler.try_become_leader(conn):
                conn.commit()
                self._leader_conn = conn
            else:
                conn.close()
                return
        with self.engine.begin() as conn:
            scheduler.tick(conn, SCHEDULES)

    def run_forever(self) -> None:
        log.info("worker_iniciado", worker_id=self.worker_id, handlers=sorted(HANDLERS))
        while not self._stop:
            _sinal_de_vida()
            self._scheduler_tick()
            if not self.run_once():
                time.sleep(self.poll_seconds)
        if self._leader_conn is not None:
            self._leader_conn.close()
        log.info("worker_encerrado", worker_id=self.worker_id)


# Padrão portátil (no contêiner, o compose define /tmp/virtusgov-worker.alive explicitamente).
HEARTBEAT = os.environ.get(
    "WORKER_HEARTBEAT_FILE", str(Path(tempfile.gettempdir()) / "virtusgov-worker.alive")
)
_heartbeat_avisado = False


def _sinal_de_vida() -> None:
    """Atualiza o arquivo de vida usado pelo healthcheck do contêiner (falha não derruba e é
    registrada uma única vez, sem repetir o aviso a cada volta do laço)."""
    global _heartbeat_avisado
    try:
        Path(HEARTBEAT).touch()
    except OSError as exc:
        if not _heartbeat_avisado:
            log.warning("heartbeat_falhou", erro=type(exc).__name__)
            _heartbeat_avisado = True


def main() -> None:
    configure_logging(os.environ.get("LOG_LEVEL", "INFO"))
    url = os.environ.get("INGESTION_DATABASE_URL")
    if not url:
        raise SystemExit("defina INGESTION_DATABASE_URL (papel virtus_ingestion)")
    import virtusgov.ingestion.registry  # noqa: F401 — registra handlers e agendamentos

    worker = Worker(make_engine(url, pool_size=3))

    def _handle(signum: int, _frame: FrameType | None) -> None:
        log.info("sinal_recebido", signal=signum)
        worker.stop()

    signal.signal(signal.SIGTERM, _handle)
    signal.signal(signal.SIGINT, _handle)
    worker.run_forever()


if __name__ == "__main__":
    main()
