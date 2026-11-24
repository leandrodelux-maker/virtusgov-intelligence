import random
from typing import Any

import pytest

from virtusgov.queue.jobs import MAX_ERROR_LEN, backoff_seconds, enqueue, sanitize_error


def test_backoff_cresce_exponencialmente_com_jitter() -> None:
    rng = random.Random(42)
    for attempt, ceiling in [(1, 30), (2, 60), (3, 120), (4, 240)]:
        value = backoff_seconds(attempt, rng=rng)
        assert ceiling * 0.5 <= value <= ceiling


def test_backoff_respeita_teto() -> None:
    assert backoff_seconds(30, cap=3600, rng=random.Random(1)) <= 3600


def test_backoff_rejeita_tentativa_invalida() -> None:
    with pytest.raises(ValueError):
        backoff_seconds(0)


def test_sanitize_error_remove_controle_e_trunca() -> None:
    out = sanitize_error("linha1\r\nlinha2\x00" + "x" * 5000)
    assert "\n" not in out and "\x00" not in out
    assert len(out) == MAX_ERROR_LEN


def test_enqueue_rejeita_payload_com_segredo() -> None:
    class _NoConn:
        def execute(self, *_: Any) -> Any:
            raise AssertionError("não deveria consultar o banco")

    with pytest.raises(ValueError, match="sensível"):
        enqueue(_NoConn(), "cgu.emendas", {"api_key": "x"})  # type: ignore[arg-type]
