"""Logs estruturados em JSON com redação de dados sensíveis."""

import logging
import sys
from collections.abc import Mapping, MutableMapping
from typing import Any

import structlog

REDACTED = "[REDIGIDO]"

_SENSITIVE_FRAGMENTS = (
    "password",
    "senha",
    "secret",
    "token",
    "authorization",
    "cookie",
    "cpf",
    "api_key",
    "apikey",
    "chave",
    "credential",
)


def _is_sensitive(key: str) -> bool:
    lowered = key.lower()
    return any(fragment in lowered for fragment in _SENSITIVE_FRAGMENTS)


def _redact_value(value: Any) -> Any:
    if isinstance(value, Mapping):
        return redact(value)
    if isinstance(value, list | tuple):
        return [_redact_value(v) for v in value]
    return value


def redact(data: Mapping[str, Any]) -> dict[str, Any]:
    """Retorna cópia com valores de chaves sensíveis mascarados (recursivo)."""
    return {
        key: REDACTED if _is_sensitive(str(key)) else _redact_value(value)
        for key, value in data.items()
    }


def _redact_processor(
    _logger: Any, _method: str, event_dict: MutableMapping[str, Any]
) -> MutableMapping[str, Any]:
    return redact(event_dict)


def configure_logging(level: str = "INFO") -> None:
    logging.basicConfig(format="%(message)s", stream=sys.stdout, level=level)
    # Bibliotecas HTTP registram URLs completas em INFO; URLs podem carregar parâmetros
    # sensíveis de outras fontes. Os conectores registram o que é necessário, já redigido.
    for noisy in ("httpx2", "httpcore", "httpcore2"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso", utc=True),
            _redact_processor,
            structlog.processors.format_exc_info,
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(logging.getLevelName(level)),
        cache_logger_on_first_use=True,
    )


def get_logger(name: str) -> Any:
    return structlog.get_logger(name)
