"""Sessão autenticada, contexto de tenant por transação, CSRF, permissões e rate limit.

Regras:
- A organização ativa vem SEMPRE da sessão validada no banco (core.resolve_session), nunca
  de parâmetro do cliente.
- Contexto aplicado com set_config(..., true): vale só para a transação (seguro com pool).
- Operações que precisam persistir mesmo quando a requisição falha (rate limit, contador de
  falhas de login) usam transações próprias e já confirmadas.
"""

import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass

from fastapi import Request
from sqlalchemy import Connection, Engine, text

from virtusgov.api.errors import ApiError
from virtusgov.config import Settings
from virtusgov.security import tokens

COOKIE_NAME = "__Host-virtus_session"
CSRF_HEADER = "x-csrf-token"
UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


@dataclass(frozen=True, slots=True)
class SessionInfo:
    session_id: uuid.UUID
    user_id: uuid.UUID
    email: str
    display_name: str
    is_platform_admin: bool
    mfa_enabled: bool
    mfa_verified: bool
    organization_id: uuid.UUID | None
    role: str | None


def settings_of(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def engine_of(request: Request) -> Engine:
    engine: Engine = request.app.state.engine
    return engine


def set_context(
    conn: Connection,
    *,
    user: uuid.UUID | None,
    organization: uuid.UUID | None = None,
    platform_admin: bool = False,
) -> None:
    conn.execute(
        text(
            "SELECT set_config('app.user_id', :u, true),"
            " set_config('app.organization_id', :o, true),"
            " set_config('app.platform_admin', :a, true)"
        ),
        {"u": str(user or ""), "o": str(organization or ""), "a": "on" if platform_admin else ""},
    )


@contextmanager
def anonymous_tx(request: Request) -> Iterator[Connection]:
    with engine_of(request).begin() as conn:
        set_context(conn, user=None)
        yield conn


@contextmanager
def session_tx(
    request: Request, info: SessionInfo, *, platform_admin: bool = False
) -> Iterator[Connection]:
    """Transação com contexto do usuário e da organização ativa da sessão."""
    with engine_of(request).begin() as conn:
        set_context(
            conn,
            user=info.user_id,
            organization=info.organization_id,
            platform_admin=platform_admin and info.is_platform_admin,
        )
        yield conn


def resolve_session(request: Request) -> SessionInfo | None:
    if hasattr(request.state, "session_info"):
        cached: SessionInfo | None = request.state.session_info
        return cached
    info: SessionInfo | None = None
    token = request.cookies.get(COOKIE_NAME)
    if token and 20 <= len(token) <= 100:
        with engine_of(request).begin() as conn:
            row = conn.execute(
                text("SELECT * FROM core.resolve_session(:h, :idle)"),
                {"h": tokens.hash_token(token), "idle": settings_of(request).session_idle_seconds},
            ).first()
        if row is not None:
            info = SessionInfo(
                session_id=row.session_id,
                user_id=row.user_id,
                email=row.email,
                display_name=row.display_name,
                is_platform_admin=row.is_platform_admin,
                mfa_enabled=row.mfa_enabled,
                mfa_verified=row.mfa_verified,
                organization_id=row.active_organization_id,
                role=row.active_role,
            )
    request.state.session_info = info
    return info


def check_csrf(request: Request, info: SessionInfo) -> None:
    if request.method in UNSAFE_METHODS and not tokens.verify_csrf(
        settings_of(request).secret_bytes, info.session_id, request.headers.get(CSRF_HEADER)
    ):
        raise ApiError(403, "Token CSRF ausente ou inválido.", code="csrf_invalido")


def auth(
    *,
    allow_mfa_pending: bool = False,
    allow_mfa_setup: bool = False,
    require_org: bool = False,
    platform_admin: bool = False,
) -> Callable[[Request], SessionInfo]:
    """Fábrica de dependências de autenticação para as rotas."""

    def dependency(request: Request) -> SessionInfo:
        info = resolve_session(request)
        if info is None:
            raise ApiError(401, "Sessão inválida ou expirada.", code="sessao_invalida")
        check_csrf(request, info)
        if info.mfa_enabled and not info.mfa_verified and not allow_mfa_pending:
            raise ApiError(403, "Conclua a verificação em duas etapas.", code="mfa_pendente")
        needs_mfa = info.is_platform_admin or info.role == "admin_org"
        if (
            settings_of(request).mfa_required_for_admins
            and needs_mfa
            and not info.mfa_enabled
            and not allow_mfa_setup
        ):
            raise ApiError(
                403,
                "Administradores devem ativar a verificação em duas etapas.",
                code="mfa_obrigatorio",
            )
        if require_org and info.organization_id is None:
            raise ApiError(403, "Selecione uma organização.", code="organizacao_necessaria")
        if platform_admin and not info.is_platform_admin:
            raise ApiError(403, "Acesso restrito à administração da plataforma.")
        return info

    return dependency


def require_permission(conn: Connection, code: str) -> None:
    allowed = conn.execute(text("SELECT core.current_has_permission(:c)"), {"c": code}).scalar()
    if not allowed:
        raise ApiError(403, "Você não tem permissão para esta ação.", code="sem_permissao")


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "desconhecido"


def hit_rate_limit(
    request: Request, bucket: str, value: str, *, limit: int, window_seconds: int
) -> bool:
    """Conta uma tentativa em transação própria (persiste mesmo se a requisição falhar)."""
    key = tokens.keyed_hash(settings_of(request).secret_bytes, bucket, value)
    with engine_of(request).begin() as conn:
        allowed = conn.execute(
            text("SELECT core.hit_rate_limit(:b, :k, :l, :w)"),
            {"b": bucket, "k": key, "l": limit, "w": window_seconds},
        ).scalar()
    return bool(allowed)


def enforce_rate_limit(
    request: Request, bucket: str, value: str, *, limit: int, window_seconds: int
) -> None:
    if not hit_rate_limit(request, bucket, value, limit=limit, window_seconds=window_seconds):
        raise ApiError(
            429,
            "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
            code="limite_excedido",
            headers={"Retry-After": str(window_seconds)},
        )
