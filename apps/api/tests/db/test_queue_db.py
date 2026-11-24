import random
import threading
from datetime import timedelta

from sqlalchemy import Engine, text

from virtusgov.queue import jobs


def _clean(engine: Engine) -> None:
    with engine.begin() as conn:
        conn.execute(
            text(
                "UPDATE ingestion.jobs SET status = 'cancelled' WHERE status IN "
                "('queued','running')"
            )
        )


def test_dedupe_de_job_ativo(ingestion_engine: Engine) -> None:
    _clean(ingestion_engine)
    with ingestion_engine.begin() as conn:
        first = jobs.enqueue(conn, "teste.dedupe", {"n": 1}, dedupe_key="k-1")
        second = jobs.enqueue(conn, "teste.dedupe", {"n": 2}, dedupe_key="k-1")
    assert first is not None
    assert second is None


def test_dois_workers_nao_pegam_o_mesmo_job(ingestion_engine: Engine) -> None:
    _clean(ingestion_engine)
    with ingestion_engine.begin() as conn:
        for i in range(20):
            jobs.enqueue(conn, "teste.concorrencia", {"i": i})

    claimed: list[str] = []
    lock = threading.Lock()

    def worker(name: str) -> None:
        while True:
            with ingestion_engine.begin() as conn:
                job = jobs.claim(conn, name, types=["teste.concorrencia"])
                if job is None:
                    return
                jobs.complete(conn, job.id, name)
            with lock:
                claimed.append(str(job.id))

    threads = [threading.Thread(target=worker, args=(f"w{i}",)) for i in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    assert len(claimed) == 20
    assert len(set(claimed)) == 20


def test_falha_repetida_vai_para_dead_letter(ingestion_engine: Engine) -> None:
    _clean(ingestion_engine)
    with ingestion_engine.begin() as conn:
        job_id = jobs.enqueue(conn, "teste.dead", {}, max_attempts=2)
    outcomes = []
    for _ in range(2):
        with ingestion_engine.begin() as conn:
            conn.execute(
                text("UPDATE ingestion.jobs SET run_after = now() WHERE id = :id"), {"id": job_id}
            )
            job = jobs.claim(conn, "w", types=["teste.dead"])
            assert job is not None
            outcomes.append(jobs.fail(conn, job.id, "w", "erro\nsimulado", rng=random.Random(1)))
    assert outcomes == ["retry", "dead"]
    with ingestion_engine.connect() as conn:
        status = conn.execute(
            text("SELECT status FROM ingestion.jobs WHERE id = :id"), {"id": job_id}
        ).scalar()
        dl = conn.execute(
            text("SELECT count(*) FROM ingestion.dead_letters WHERE job_id = :id"), {"id": job_id}
        ).scalar()
    assert status == "dead"
    assert dl == 1


def test_lease_expirado_volta_a_ser_reivindicavel(ingestion_engine: Engine) -> None:
    _clean(ingestion_engine)
    with ingestion_engine.begin() as conn:
        jobs.enqueue(conn, "teste.lease", {})
        first = jobs.claim(conn, "morto", lease=timedelta(seconds=1), types=["teste.lease"])
        assert first is not None
        conn.execute(
            text(
                "UPDATE ingestion.jobs SET lease_until = now() - interval '1 second' WHERE id = :id"
            ),
            {"id": first.id},
        )
    with ingestion_engine.begin() as conn:
        again = jobs.claim(conn, "vivo", types=["teste.lease"])
        assert again is not None and again.id == first.id and again.attempts == 2
        # O worker antigo perdeu o lease: fencing impede que conclua.
        assert jobs.complete(conn, first.id, "morto") is False
        assert jobs.complete(conn, first.id, "vivo") is True


def test_reap_envia_lease_expirado_sem_tentativas(ingestion_engine: Engine) -> None:
    _clean(ingestion_engine)
    with ingestion_engine.begin() as conn:
        job_id = jobs.enqueue(conn, "teste.reap", {}, max_attempts=1)
        assert jobs.claim(conn, "morto", types=["teste.reap"]) is not None
        conn.execute(
            text(
                "UPDATE ingestion.jobs SET lease_until = now() - interval '1 second' WHERE id = :id"
            ),
            {"id": job_id},
        )
    with ingestion_engine.begin() as conn:
        assert jobs.claim(conn, "outro", types=["teste.reap"]) is None
        assert jobs.reap_expired(conn) >= 1
        status = conn.execute(
            text("SELECT status FROM ingestion.jobs WHERE id = :id"), {"id": job_id}
        ).scalar()
    assert status == "dead"


def test_runtime_le_mas_nao_reivindica_jobs(runtime_engine: Engine) -> None:
    with runtime_engine.connect() as conn:
        conn.execute(text("SELECT count(*) FROM ingestion.jobs")).scalar()
        try:
            conn.execute(text("UPDATE ingestion.jobs SET status = 'running'"))
            raise AssertionError("runtime não deveria atualizar jobs")
        except Exception as exc:  # noqa: BLE001
            assert "permission denied" in str(exc).lower() or "permissão" in str(exc).lower()
