"""Respostas de erro no formato RFC 9457 (application/problem+json), em PT-BR."""

from collections.abc import Mapping
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError
from starlette.exceptions import HTTPException as StarletteHTTPException

from virtusgov.logging import get_logger

PROBLEM_JSON = "application/problem+json"
log = get_logger(__name__)

_TITLES_PT = {
    400: "Requisição inválida",
    401: "Autenticação necessária",
    403: "Acesso negado",
    404: "Recurso não encontrado",
    405: "Método não permitido",
    409: "Conflito",
    413: "Conteúdo muito grande",
    422: "Dados inválidos",
    429: "Muitas requisições",
    500: "Erro interno",
    503: "Serviço indisponível",
}


_VALIDATION_PT: dict[str, str] = {
    "missing": "Campo obrigatório.",
    "string_too_short": "Deve ter ao menos {min_length} caracteres.",
    "string_too_long": "Deve ter no máximo {max_length} caracteres.",
    "string_pattern_mismatch": "Formato inválido.",
    "string_type": "Informe um texto.",
    "int_parsing": "Informe um número inteiro.",
    "int_type": "Informe um número inteiro.",
    "bool_parsing": "Informe verdadeiro ou falso.",
    "uuid_parsing": "Identificador inválido.",
    "uuid_type": "Identificador inválido.",
    "extra_forbidden": "Campo não permitido.",
    "literal_error": "Valor não permitido.",
    "enum": "Valor não permitido.",
    "greater_than_equal": "Deve ser maior ou igual a {ge}.",
    "less_than_equal": "Deve ser menor ou igual a {le}.",
    "too_long": "Deve ter no máximo {max_length} itens.",
    "too_short": "Deve ter ao menos {min_length} itens.",
    "json_invalid": "JSON inválido.",
    "dict_type": "Informe um objeto.",
    "list_type": "Informe uma lista.",
}


def validation_message(err: Mapping[str, Any]) -> str:
    """Mensagem de validação em PT-BR a partir do tipo de erro do Pydantic."""
    kind = str(err.get("type", ""))
    if kind == "value_error":  # validadores próprios já escrevem em PT-BR
        return str(err.get("msg", "Valor inválido.")).removeprefix("Value error, ")
    template = _VALIDATION_PT.get(kind)
    if template is None:
        return "Valor inválido."
    try:
        return template.format(**(err.get("ctx") or {}))
    except KeyError, IndexError:
        return template


class ApiError(Exception):
    """Erro de negócio/segurança exibível ao usuário, com código estável opcional."""

    def __init__(
        self,
        status: int,
        detail: str,
        *,
        code: str | None = None,
        headers: Mapping[str, str] | None = None,
    ) -> None:
        super().__init__(detail)
        self.status = status
        self.detail = detail
        self.code = code
        self.headers = headers


def problem(
    request: Request,
    status: int,
    *,
    detail: str | None = None,
    title: str | None = None,
    errors: list[dict[str, str]] | None = None,
    code: str | None = None,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    body: dict[str, Any] = {
        "type": "about:blank",
        "title": title or _TITLES_PT.get(status) or HTTPStatus(status).phrase,
        "status": status,
        "instance": request.url.path,
        "request_id": getattr(request.state, "request_id", None),
    }
    if detail:
        body["detail"] = detail
    if code:
        body["codigo"] = code
    if errors:
        body["errors"] = errors
    return JSONResponse(body, status_code=status, media_type=PROBLEM_JSON, headers=headers)


# SQLSTATE próprios levantados por triggers/funções (migração 0014).
_REGRAS_DO_BANCO = {
    "VG001": (409, "limite_do_plano"),
    "VG002": (403, "aprovacao_pelo_autor"),
}


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def _api_error(request: Request, exc: ApiError) -> JSONResponse:
        return problem(request, exc.status, detail=exc.detail, code=exc.code, headers=exc.headers)

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) and exc.status_code < 500 else None
        if detail in {HTTPStatus(exc.status_code).phrase, "Not Found"}:
            detail = None
        return problem(request, exc.status_code, detail=detail, headers=exc.headers)

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError) -> JSONResponse:
        errors = [
            {
                "campo": ".".join(str(p) for p in err.get("loc", ())),
                "mensagem": validation_message(err),
            }
            for err in exc.errors()
        ]
        return problem(request, 422, errors=errors)

    @app.exception_handler(DBAPIError)
    async def _db(request: Request, exc: DBAPIError) -> JSONResponse:
        """Regras de negócio aplicadas no banco (SQLSTATE próprio, mensagem em PT-BR)."""
        sqlstate = getattr(exc.orig, "sqlstate", None)
        diag = getattr(exc.orig, "diag", None)
        mensagem = getattr(diag, "message_primary", None)
        if sqlstate in _REGRAS_DO_BANCO:
            status_code, code = _REGRAS_DO_BANCO[sqlstate]
            return problem(request, status_code, detail=mensagem, code=code)
        log.error("erro_nao_tratado", path=request.url.path, error_type=type(exc).__name__)
        return problem(request, 500)

    @app.exception_handler(Exception)
    async def _unhandled(request: Request, exc: Exception) -> JSONResponse:
        log.error("erro_nao_tratado", path=request.url.path, error_type=type(exc).__name__)
        return problem(request, 500)
