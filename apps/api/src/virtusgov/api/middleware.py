"""Middlewares: correlation ID (X-Request-Id), log de acesso com duração e bloqueio de origem
cruzada."""

import json
import re
import time
import uuid
from collections import deque

import structlog
from starlette.types import ASGIApp, Message, Receive, Scope, Send

HEADER = b"x-request-id"
log = structlog.get_logger("virtusgov.acesso")
# Janela das últimas durações (ms) deste processo, para p95 em /admin/operacao.
LATENCIAS: deque[float] = deque(maxlen=2000)
# Identificadores no caminho (UUID, CNPJ, códigos numéricos) viram marcadores: o log mede rotas,
# não registra quais objetos foram consultados.
_UUID = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
_NUM = re.compile(r"/[0-9][0-9./-]{3,}(?=/|$)")


def rota_anonima(path: str) -> str:
    return _NUM.sub("/{n}", _UUID.sub("{id}", path))


def p95() -> float | None:
    if not LATENCIAS:
        return None
    ordenadas = sorted(LATENCIAS)
    return round(ordenadas[min(len(ordenadas) - 1, int(len(ordenadas) * 0.95))], 1)


def _valid(value: str) -> bool:
    try:
        return str(uuid.UUID(value)) == value.lower() and len(value) == 36
    except ValueError:
        return False


class OriginGuardMiddleware:
    """Bloqueia requisições que alteram estado vindas de outra origem (defesa contra CSRF).

    Navegadores enviam Origin e Sec-Fetch-Site em POST/PUT/PATCH/DELETE; clientes não-navegador
    podem omiti-los (não são vetor de CSRF). Complementa o token CSRF das rotas autenticadas.
    """

    def __init__(self, app: ASGIApp, allowed_origin: str) -> None:
        self.app = app
        self.allowed_origin = allowed_origin.lower()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] in {"POST", "PUT", "PATCH", "DELETE"}:
            headers = dict(scope.get("headers") or [])
            origin = headers.get(b"origin", b"").decode("latin-1").lower()
            fetch_site = headers.get(b"sec-fetch-site", b"").decode("latin-1").lower()
            if (origin and origin != self.allowed_origin) or fetch_site == "cross-site":
                await _reject(send, scope)
                return
        await self.app(scope, receive, send)


async def _reject(send: Send, scope: Scope) -> None:
    body = json.dumps(
        {
            "type": "about:blank",
            "title": "Acesso negado",
            "status": 403,
            "detail": "Origem da requisição não permitida.",
            "codigo": "origem_invalida",
            "instance": scope.get("path"),
        },
        ensure_ascii=False,
    ).encode("utf-8")
    await send(
        {
            "type": "http.response.start",
            "status": 403,
            "headers": [
                (b"content-type", b"application/problem+json"),
                (b"content-length", str(len(body)).encode()),
            ],
        }
    )
    await send({"type": "http.response.body", "body": body})


class RequestIdMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        incoming = dict(scope.get("headers") or []).get(HEADER, b"").decode("latin-1")
        request_id = incoming.lower() if _valid(incoming) else str(uuid.uuid4())
        scope.setdefault("state", {})["request_id"] = request_id
        structlog.contextvars.bind_contextvars(request_id=request_id)

        inicio = time.perf_counter()
        status_http = 500

        async def send_with_id(message: Message) -> None:
            nonlocal status_http
            if message["type"] == "http.response.start":
                status_http = int(message["status"])
                headers = [(k, v) for k, v in message.get("headers", []) if k.lower() != HEADER]
                headers.append((HEADER, request_id.encode()))
                # A API nunca é indexada (o portal público indexável é servido pela web).
                headers.append((b"x-robots-tag", b"noindex, nofollow"))
                message["headers"] = headers
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            duracao = (time.perf_counter() - inicio) * 1000
            LATENCIAS.append(duracao)
            # Sem query string (pode conter termos de busca) e sem identificadores no caminho.
            log.info(
                "requisicao",
                metodo=scope.get("method"),
                rota=rota_anonima(str(scope.get("path", ""))),
                status=status_http,
                duracao_ms=round(duracao, 1),
            )
            structlog.contextvars.unbind_contextvars("request_id")
