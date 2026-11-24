"""Operação: log de acesso sem dados sensíveis, p95, heartbeat do worker e logs redigidos."""

import json
import logging
from pathlib import Path
from typing import Any

import pytest
import structlog
from fastapi.testclient import TestClient

from virtusgov.api import middleware
from virtusgov.api.app import create_app
from virtusgov.config import Settings
from virtusgov.logging import configure_logging, redact


class _Engine:
    def connect(self) -> Any:
        raise RuntimeError("sem banco neste teste")


def test_rota_anonima_remove_identificadores() -> None:
    assert (
        middleware.rota_anonima("/api/v1/dossies/01a20c66-a002-77c8-937a-d1202f8e2ef6/documentos")
        == "/api/v1/dossies/{id}/documentos"
    )
    assert (
        middleware.rota_anonima("/api/v1/fornecedores/01409580000138/sancoes")
        == "/api/v1/fornecedores/{n}/sancoes"
    )
    assert middleware.rota_anonima("/api/v1/saude/vivo") == "/api/v1/saude/vivo"


def test_p95() -> None:
    middleware.LATENCIAS.clear()
    assert middleware.p95() is None
    middleware.LATENCIAS.extend(float(i) for i in range(1, 101))
    assert middleware.p95() == 96.0
    middleware.LATENCIAS.clear()


def test_log_de_acesso_sem_query_nem_corpo(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    configure_logging("INFO")
    settings = Settings(
        database_url="postgresql+psycopg://u:p@localhost:1/x",
        app_env="test",
        storage_root=str(tmp_path),
    )
    app = create_app(settings, engine=_Engine())  # type: ignore[arg-type]
    client = TestClient(app, raise_server_exceptions=False)
    client.get("/api/v1/saude/vivo?termo=SEGREDO-DE-BUSCA")
    client.post("/api/v1/auth/login", json={"email": "a@b.gov.br", "senha": "SENHA-SECRETA-123"})
    saida = capsys.readouterr().out
    linhas = [json.loads(x) for x in saida.splitlines() if x.startswith("{")]
    acessos = [x for x in linhas if x.get("event") == "requisicao"]
    assert acessos and acessos[0]["rota"] == "/api/v1/saude/vivo"
    assert {"metodo", "status", "duracao_ms", "request_id"} <= set(acessos[0])
    assert "SEGREDO-DE-BUSCA" not in saida and "SENHA-SECRETA-123" not in saida
    structlog.reset_defaults()
    logging.getLogger().handlers.clear()


def test_redacao_de_chaves_sensiveis_no_log() -> None:
    evento = {
        "authorization": "Bearer abc",
        "cookie": "__Host-virtus_session=xyz",
        "senha": "x",
        "api_key": "k",
        "dados": {"token": "t", "ok": 1},
    }
    limpo = redact(evento)
    assert "abc" not in str(limpo) and "xyz" not in str(limpo) and limpo["dados"]["ok"] == 1


def test_heartbeat_do_worker(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from virtusgov.worker import __main__ as worker

    alvo = tmp_path / "vivo"
    monkeypatch.setattr(worker, "HEARTBEAT", str(alvo))
    worker._sinal_de_vida()
    assert alvo.exists()


def test_heartbeat_falha_avisada_uma_vez(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Pasta inexistente (ex.: /tmp no Windows): o laço segue e o aviso não se repete."""
    from virtusgov.worker import __main__ as worker

    avisos: list[str] = []
    monkeypatch.setattr(worker, "HEARTBEAT", str(tmp_path / "nao-existe" / "vivo"))
    monkeypatch.setattr(worker, "_heartbeat_avisado", False)
    monkeypatch.setattr(worker.log, "warning", lambda evento, **_: avisos.append(evento))
    for _ in range(5):
        worker._sinal_de_vida()
    assert avisos == ["heartbeat_falhou"]
