from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from virtusgov.api.app import create_app
from virtusgov.config import Settings


class _FailingConnection:
    def __enter__(self) -> _FailingConnection:
        raise OperationalError("SELECT 1", {}, Exception("senha=segredo host=db-interno"))

    def __exit__(self, *exc: Any) -> None:
        return None


class _FailingEngine:
    def connect(self) -> _FailingConnection:
        return _FailingConnection()


class _OkConnection:
    def __enter__(self) -> _OkConnection:
        return self

    def __exit__(self, *exc: Any) -> None:
        return None

    def execute(self, *_: Any) -> None:
        return None


class _OkEngine:
    def connect(self) -> _OkConnection:
        return _OkConnection()


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        database_url="postgresql+psycopg://u:p@localhost:1/x",
        app_env="test",
        storage_root=str(tmp_path / "documentos"),
    )


def test_vivo_retorna_ok(settings: Settings) -> None:
    client = TestClient(create_app(settings, engine=_OkEngine()))  # type: ignore[arg-type]
    resp = client.get("/api/v1/saude/vivo")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_pronto_ok_quando_banco_responde(settings: Settings) -> None:
    client = TestClient(create_app(settings, engine=_OkEngine()))  # type: ignore[arg-type]
    resp = client.get("/api/v1/saude/pronto")
    assert resp.status_code == 200
    assert resp.json() == {"status": "pronto"}


def test_pronto_503_sem_vazar_detalhes(settings: Settings) -> None:
    client = TestClient(create_app(settings, engine=_FailingEngine()))  # type: ignore[arg-type]
    resp = client.get("/api/v1/saude/pronto")
    assert resp.status_code == 503
    assert resp.headers["content-type"].startswith("application/problem+json")
    body = resp.json()
    assert body["status"] == 503
    assert body["title"]
    assert "segredo" not in resp.text
    assert "db-interno" not in resp.text


def test_rota_inexistente_retorna_problem_json(settings: Settings) -> None:
    client = TestClient(create_app(settings, engine=_OkEngine()))  # type: ignore[arg-type]
    resp = client.get("/api/v1/nao-existe")
    assert resp.status_code == 404
    assert resp.headers["content-type"].startswith("application/problem+json")
    assert resp.json()["request_id"] == resp.headers["x-request-id"]


def test_request_id_valido_e_ecoado(settings: Settings) -> None:
    client = TestClient(create_app(settings, engine=_OkEngine()))  # type: ignore[arg-type]
    rid = "0b1e2c3d-4f50-4a61-8b72-9c83d94ea5f6"
    resp = client.get("/api/v1/saude/vivo", headers={"X-Request-Id": rid})
    assert resp.headers["x-request-id"] == rid
    assert resp.headers["x-robots-tag"] == "noindex, nofollow", "API nunca indexada (P36)"


def test_request_id_invalido_e_substituido(settings: Settings) -> None:
    client = TestClient(create_app(settings, engine=_OkEngine()))  # type: ignore[arg-type]
    resp = client.get("/api/v1/saude/vivo", headers={"X-Request-Id": "x\r\ninjecao" * 20})
    rid = resp.headers["x-request-id"]
    assert "injecao" not in rid
    assert len(rid) == 36


def test_validacao_retorna_422_problem_json(settings: Settings) -> None:
    app = create_app(settings, engine=_OkEngine())  # type: ignore[arg-type]

    @app.get("/api/v1/_teste/{numero}")
    def _rota(numero: int) -> dict[str, int]:
        return {"numero": numero}

    client = TestClient(app)
    resp = client.get("/api/v1/_teste/abc")
    assert resp.status_code == 422
    body = resp.json()
    assert body["errors"][0]["campo"].endswith("numero")
    assert resp.headers["content-type"].startswith("application/problem+json")


def test_mensagens_de_validacao_em_portugues(settings: Settings) -> None:
    from pydantic import BaseModel, Field

    app = create_app(settings, engine=_OkEngine())  # type: ignore[arg-type]

    class Corpo(BaseModel):
        nome: str = Field(min_length=3)
        codigo: str = Field(pattern=r"^[0-9]{7}$")
        quantidade: int

    @app.post("/api/v1/_teste/validacao")
    def _rota(corpo: Corpo) -> dict[str, str]:
        return {"ok": "sim"}

    client = TestClient(app)
    resp = client.post("/api/v1/_teste/validacao", json={"nome": "a", "codigo": "x"})
    assert resp.status_code == 422
    msgs = {e["campo"].split(".")[-1]: e["mensagem"] for e in resp.json()["errors"]}
    assert msgs["nome"] == "Deve ter ao menos 3 caracteres."
    assert msgs["codigo"] == "Formato inválido."
    assert msgs["quantidade"] == "Campo obrigatório."


def test_pronto_503_quando_armazenamento_nao_gravavel(tmp_path: Path) -> None:
    """Volume de documentos ausente/sem permissão aparece no healthcheck, não no 1º upload."""
    arquivo = tmp_path / "nao-e-diretorio"
    arquivo.write_text("x")
    settings = Settings(
        database_url="postgresql+psycopg://u:p@localhost:1/x",
        app_env="test",
        storage_root=str(arquivo / "documentos"),
    )
    client = TestClient(create_app(settings, engine=_OkEngine()))  # type: ignore[arg-type]
    resp = client.get("/api/v1/saude/pronto")
    assert resp.status_code == 503
    assert "Armazenamento" in resp.json()["detail"]
    assert str(tmp_path) not in resp.text, "caminho interno não pode vazar"
