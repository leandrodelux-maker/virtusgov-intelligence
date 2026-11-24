from typing import Any

import pytest

from virtusgov.worker import __main__ as worker_mod


class _EngineProibido:
    def begin(self) -> Any:
        raise AssertionError("worker sem handlers não deve reivindicar jobs")

    connect = begin


def test_worker_sem_handlers_nao_reivindica_jobs(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(worker_mod, "HANDLERS", {})
    worker = worker_mod.Worker(_EngineProibido())  # type: ignore[arg-type]
    assert worker.run_once() is False
