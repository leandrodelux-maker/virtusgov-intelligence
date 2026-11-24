"""Endpoints de saúde: liveness e readiness, sem expor detalhes internos."""

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from virtusgov.api.errors import problem
from virtusgov.logging import get_logger

router = APIRouter(prefix="/saude", tags=["saúde"])
log = get_logger(__name__)


@router.get("/vivo", summary="Liveness")
def vivo() -> dict[str, str]:
    return {"status": "ok"}


@router.get(
    "/pronto",
    summary="Readiness (verifica o banco)",
    response_model=None,
    responses={503: {"description": "Dependência indisponível"}},
)
def pronto(request: Request) -> dict[str, str] | JSONResponse:
    engine = request.app.state.engine
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        log.warning("readiness_falhou", error_type=type(exc).__name__)
        return problem(request, 503, detail="Banco de dados indisponível.")
    return {"status": "pronto"}
