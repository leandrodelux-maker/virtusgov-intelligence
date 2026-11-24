import pytest

from virtusgov.config import Settings
from virtusgov.ids import new_id
from virtusgov.logging import REDACTED, redact


def test_redact_mascara_chaves_sensiveis_em_profundidade() -> None:
    data = {
        "usuario": "ana",
        "password": "x",
        "nested": {"Authorization": "Bearer abc", "lista": [{"api_key": "k", "ok": 1}]},
        "cpf": "12345678900",
        "session_token": "t",
    }
    out = redact(data)
    assert out["usuario"] == "ana"
    assert out["password"] == REDACTED
    assert out["nested"]["Authorization"] == REDACTED
    assert out["nested"]["lista"][0]["api_key"] == REDACTED
    assert out["nested"]["lista"][0]["ok"] == 1
    assert out["cpf"] == REDACTED
    assert out["session_token"] == REDACTED
    assert data["password"] == "x", "não deve mutar o original"


def test_new_id_e_uuid7_ordenavel() -> None:
    a, b = new_id(), new_id()
    assert a.version == 7
    assert a != b
    assert a.int >> 80 <= b.int >> 80  # prefixo de tempo (ms) não decresce


def test_settings_rejeita_ambiente_desconhecido() -> None:
    with pytest.raises(ValueError):
        Settings(database_url="postgresql+psycopg://u:p@h/d", app_env="qualquer")


def test_settings_repr_nao_expoe_senha_do_banco() -> None:
    s = Settings(database_url="postgresql+psycopg://u:minha-senha@h/d", app_env="test")
    assert "minha-senha" not in repr(s)


def test_variavel_de_ambiente_vazia_vale_como_nao_definida(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://u:p@h/d")
    monkeypatch.setenv("UPLOAD_MAX_BYTES", "")
    monkeypatch.setenv("SMTP_HOST", "")
    s = Settings()
    assert s.upload_max_bytes == 20 * 1024 * 1024
    assert s.smtp_host is None
