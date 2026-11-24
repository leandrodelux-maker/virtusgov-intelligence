"""Fábrica da aplicação FastAPI."""

from fastapi import APIRouter, FastAPI
from sqlalchemy import Engine

from virtusgov import __version__
from virtusgov.api import health
from virtusgov.api.errors import install_error_handlers
from virtusgov.api.middleware import OriginGuardMiddleware, RequestIdMiddleware
from virtusgov.api.routes import (
    admin,
    alertas,
    auth,
    buscas,
    compras,
    convenios,
    dados,
    dossies,
    emendas,
    fiscal,
    fornecedores,
    ia,
    importacoes,
    organizacao,
    saas,
    visao_geral,
)
from virtusgov.config import Settings, get_settings
from virtusgov.db.engine import make_engine
from virtusgov.logging import configure_logging
from virtusgov.mail import Mailer, build_mailer

API_PREFIX = "/api/v1"


def create_app(
    settings: Settings | None = None,
    engine: Engine | None = None,
    mailer: Mailer | None = None,
) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)

    docs_enabled = not settings.is_production
    app = FastAPI(
        title="VirtusGov Intelligence API",
        version=__version__,
        openapi_url=f"{API_PREFIX}/openapi.json",
        docs_url=f"{API_PREFIX}/docs" if docs_enabled else None,
        redoc_url=None,
    )
    app.state.settings = settings
    app.state.engine = engine or make_engine(
        settings.database_url.get_secret_value(),
        pool_size=settings.db_pool_size,
        statement_timeout_ms=settings.db_statement_timeout_ms,
    )
    app.state.mailer = mailer or build_mailer(settings)

    install_error_handlers(app)
    # Ordem: o último adicionado executa primeiro (RequestId envolve tudo).
    app.add_middleware(OriginGuardMiddleware, allowed_origin=settings.allowed_origin)
    app.add_middleware(RequestIdMiddleware)

    v1 = APIRouter(prefix=API_PREFIX)
    v1.include_router(health.router)
    v1.include_router(auth.router)
    v1.include_router(organizacao.router)
    v1.include_router(buscas.router)
    v1.include_router(dados.router)
    v1.include_router(emendas.router)
    v1.include_router(visao_geral.router)
    v1.include_router(dossies.router)
    v1.include_router(convenios.router)
    v1.include_router(compras.router)
    v1.include_router(fornecedores.router)
    v1.include_router(fiscal.router)
    v1.include_router(importacoes.router)
    v1.include_router(alertas.router)
    v1.include_router(alertas.relatorios_router)
    v1.include_router(ia.router)
    v1.include_router(saas.admin_router)
    v1.include_router(saas.org_router)
    v1.include_router(saas.pub_router)
    v1.include_router(saas.publico_router)
    v1.include_router(saas.onboarding_router)
    v1.include_router(admin.router)
    app.include_router(v1)
    return app
