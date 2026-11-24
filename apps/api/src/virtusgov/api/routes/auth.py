"""Autenticação: login, logout, sessão, organização ativa, senha e verificação em duas etapas."""

import base64
import uuid
from dataclasses import replace
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response, status
from pydantic import Field
from sqlalchemy import Connection, text

from virtusgov import audit, email_fila
from virtusgov.api.context import (
    COOKIE_NAME,
    SessionInfo,
    anonymous_tx,
    auth,
    client_ip,
    enforce_rate_limit,
    engine_of,
    hit_rate_limit,
    session_tx,
    set_context,
    settings_of,
)
from virtusgov.api.errors import ApiError
from virtusgov.api.schemas import (
    Email,
    Entrada,
    Mensagem,
    OrganizacaoResumo,
    SenhaEntrada,
    SessaoOut,
    UsuarioOut,
)
from virtusgov.config import Settings
from virtusgov.ids import new_id
from virtusgov.mail import Mailer, Message
from virtusgov.security import crypto, passwords, recuperacao, tokens, totp

router = APIRouter(tags=["autenticação"])

MAX_FAILURES = 10
LOCK_SECONDS = 15 * 60
RESET_TTL_SECONDS = 30 * 60
INVALID_CREDENTIALS = "E-mail ou senha inválidos."


# ------------------------------------------------------------------ modelos


class LoginIn(Entrada):
    email: Email
    senha: SenhaEntrada


class TrocaOrganizacaoIn(Entrada):
    organizacao_id: uuid.UUID


class RecuperacaoIn(Entrada):
    email: Email


class RedefinicaoIn(Entrada):
    token: Annotated[str, Field(min_length=20, max_length=100)]
    nova_senha: SenhaEntrada


class TrocaSenhaIn(Entrada):
    senha_atual: SenhaEntrada
    nova_senha: SenhaEntrada


class CodigoIn(Entrada):
    codigo: Annotated[str, Field(min_length=6, max_length=6, pattern=r"^[0-9]{6}$")]


class MfaConfiguracaoOut(Entrada):
    otpauth_uri: str
    segredo: str


class GerarCodigosIn(Entrada):
    senha_atual: SenhaEntrada


class CodigoRecuperacaoIn(Entrada):
    codigo: Annotated[str, Field(min_length=10, max_length=16)]


class CodigosRecuperacaoOut(Entrada):
    codigos: list[str] = Field(description="Exibidos UMA vez; só o HMAC fica guardado.")
    gerados_em: datetime


class CodigosRecuperacaoStatus(Entrada):
    restantes: int
    gerados_em: datetime | None


# ------------------------------------------------------------------ utilitários


def _request_id(request: Request) -> str | None:
    rid: str | None = getattr(request.state, "request_id", None)
    return rid


def _mailer(request: Request) -> Mailer:
    mailer: Mailer = request.app.state.mailer
    return mailer


def _mfa_key(settings: Settings) -> bytes:
    if settings.mfa_encryption_key is None:
        raise ApiError(
            503,
            "Verificação em duas etapas indisponível: chave de cifra não configurada.",
            code="mfa_indisponivel",
        )
    return crypto.load_key(settings.mfa_encryption_key.get_secret_value())


def _set_cookie(response: Response, token: str, settings: Settings) -> None:
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=settings.session_absolute_seconds,
        path="/",
        secure=True,
        httponly=True,
        samesite="lax",
    )


def _clear_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/", secure=True, httponly=True, samesite="lax")


def _organizacoes(conn: Connection, user_id: uuid.UUID) -> list[OrganizacaoResumo]:
    rows = conn.execute(
        text(
            """
            SELECT o.id, o.name, o.slug, o.type, m.role
              FROM core.memberships m
              JOIN core.organizations o ON o.id = m.organization_id
             WHERE m.user_id = :u AND m.status = 'ativo' AND o.status = 'ativa'
             ORDER BY o.name
            """
        ),
        {"u": user_id},
    ).all()
    return [
        OrganizacaoResumo(id=r.id, nome=r.name, slug=r.slug, tipo=r.type, papel=r.role)
        for r in rows
    ]


def build_sessao(conn: Connection, info: SessionInfo, settings: Settings) -> SessaoOut:
    permissoes: list[str] = []
    if info.role:
        permissoes = list(
            conn.execute(
                text(
                    "SELECT permission_code FROM core.role_permissions WHERE role = :r "
                    "ORDER BY permission_code"
                ),
                {"r": info.role},
            ).scalars()
        )
    needs_mfa = info.is_platform_admin or info.role == "admin_org"
    return SessaoOut(
        usuario=UsuarioOut(
            id=info.user_id,
            nome=info.display_name,
            email=info.email,
            admin_plataforma=info.is_platform_admin,
            mfa_ativo=info.mfa_enabled,
        ),
        csrf_token=tokens.csrf_token(settings.secret_bytes, info.session_id),
        mfa_pendente=info.mfa_enabled and not info.mfa_verified,
        mfa_obrigatorio=settings.mfa_required_for_admins and needs_mfa and not info.mfa_enabled,
        organizacoes=_organizacoes(conn, info.user_id),
        organizacao_ativa=info.organization_id,
        papel=info.role,
        permissoes=permissoes,
    )


# ------------------------------------------------------------------ login e sessão


@router.post("/auth/login", response_model=SessaoOut, summary="Entrar")
def login(body: LoginIn, request: Request, response: Response) -> SessaoOut:
    settings = settings_of(request)
    enforce_rate_limit(request, "login.ip", client_ip(request), limit=30, window_seconds=900)
    enforce_rate_limit(request, "login.email", body.email, limit=5, window_seconds=900)

    with anonymous_tx(request) as conn:
        cred = conn.execute(
            text("SELECT * FROM core.auth_credentials(:e)"), {"e": body.email}
        ).first()
    # Sempre verifica (hash fictício se não existir) para não revelar por tempo de resposta.
    password_ok = passwords.verify_password(cred.password_hash if cred else None, body.senha)
    locked = bool(cred and cred.locked_until and cred.locked_until > datetime.now(UTC))

    if cred is None or not password_ok or locked or cred.status != "ativo":
        motivo = (
            "usuario_inexistente"
            if cred is None
            else "bloqueado"
            if locked or cred.status != "ativo"
            else "senha_incorreta"
        )
        with anonymous_tx(request) as conn:
            if cred is not None and not locked:
                conn.execute(
                    text("SELECT core.register_login_result(:u, false, :m, :l)"),
                    {"u": cred.user_id, "m": MAX_FAILURES, "l": LOCK_SECONDS},
                )
            audit.record(
                conn,
                "auth.login_falhou",
                object_type="usuario" if cred else None,
                object_id=cred.user_id if cred else None,
                request_id=_request_id(request),
                metadata={"motivo": motivo},
            )
        raise ApiError(401, INVALID_CREDENTIALS, code="credenciais_invalidas")

    token = tokens.new_token()
    session_id = new_id()
    with engine_of(request).begin() as conn:
        set_context(conn, user=cred.user_id)
        if passwords.needs_rehash(cred.password_hash):
            conn.execute(
                text("SELECT core.rehash_password(:u, :old, :new)"),
                {
                    "u": cred.user_id,
                    "old": cred.password_hash,
                    "new": passwords.hash_password(body.senha),
                },
            )
        conn.execute(
            text("SELECT core.register_login_result(:u, true, :m, :l)"),
            {"u": cred.user_id, "m": MAX_FAILURES, "l": LOCK_SECONDS},
        )
        conn.execute(
            text("SELECT core.create_session(:sid, :u, :h, :idle, :abs, :ua, :mfa)"),
            {
                "sid": session_id,
                "u": cred.user_id,
                "h": tokens.hash_token(token),
                "idle": settings.session_idle_seconds,
                "abs": settings.session_absolute_seconds,
                "ua": request.headers.get("user-agent", "")[:300],
                "mfa": not cred.mfa_enabled,
            },
        )
        orgs = _organizacoes(conn, cred.user_id)
        if len(orgs) == 1:
            conn.execute(
                text("SELECT core.set_session_organization(:s, :o)"),
                {"s": session_id, "o": orgs[0].id},
            )
        audit.record(
            conn,
            "auth.login",
            actor=cred.user_id,
            object_type="sessao",
            object_id=session_id,
            request_id=_request_id(request),
            metadata={"mfa_pendente": cred.mfa_enabled},
        )
        row = conn.execute(
            text("SELECT * FROM core.resolve_session(:h, :idle)"),
            {"h": tokens.hash_token(token), "idle": settings.session_idle_seconds},
        ).one()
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
        out = build_sessao(conn, info, settings)
    _set_cookie(response, token, settings)
    return out


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT, summary="Sair")
def logout(
    request: Request,
    response: Response,
    info: Annotated[SessionInfo, Depends(auth(allow_mfa_pending=True, allow_mfa_setup=True))],
) -> Response:
    with session_tx(request, info) as conn:
        conn.execute(text("SELECT core.revoke_session(:s)"), {"s": info.session_id})
        audit.record(
            conn,
            "auth.logout",
            actor=info.user_id,
            object_type="sessao",
            object_id=info.session_id,
            request_id=_request_id(request),
        )
    response.status_code = status.HTTP_204_NO_CONTENT
    _clear_cookie(response)
    return response


@router.get("/sessao", response_model=SessaoOut, summary="Sessão atual")
def sessao_atual(
    request: Request,
    info: Annotated[SessionInfo, Depends(auth(allow_mfa_pending=True, allow_mfa_setup=True))],
) -> SessaoOut:
    with session_tx(request, info) as conn:
        return build_sessao(conn, info, settings_of(request))


@router.post("/sessao/organizacao", response_model=SessaoOut, summary="Trocar organização ativa")
def trocar_organizacao(
    body: TrocaOrganizacaoIn,
    request: Request,
    info: Annotated[SessionInfo, Depends(auth(allow_mfa_setup=True))],
) -> SessaoOut:
    with session_tx(request, info) as conn:
        role = conn.execute(
            text("SELECT core.set_session_organization(:s, :o)"),
            {"s": info.session_id, "o": body.organizacao_id},
        ).scalar()
        if role is None:
            raise ApiError(404, "Organização não encontrada.")
        updated = replace(info, organization_id=body.organizacao_id, role=role)
        set_context(conn, user=info.user_id, organization=body.organizacao_id)
        audit.record(
            conn,
            "sessao.organizacao_alterada",
            actor=info.user_id,
            organization=body.organizacao_id,
            object_type="sessao",
            object_id=info.session_id,
            request_id=_request_id(request),
        )
        return build_sessao(conn, updated, settings_of(request))


# ------------------------------------------------------------------ senha


@router.post(
    "/auth/recuperacao",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=Mensagem,
    summary="Solicitar redefinição de senha",
)
def solicitar_recuperacao(
    body: RecuperacaoIn, request: Request, tarefas: BackgroundTasks
) -> Mensagem:
    settings = settings_of(request)
    enforce_rate_limit(request, "recuperacao.ip", client_ip(request), limit=10, window_seconds=3600)
    resposta = Mensagem(
        mensagem="Se o e-mail estiver cadastrado, enviaremos as instruções em instantes."
    )
    if not hit_rate_limit(request, "recuperacao.email", body.email, limit=3, window_seconds=3600):
        return resposta  # não revela existência nem o limite por e-mail

    token = tokens.new_token()
    with anonymous_tx(request) as conn:
        row = conn.execute(
            text("SELECT * FROM core.create_password_reset(:id, :e, :h, :ttl)"),
            {
                "id": new_id(),
                "e": body.email,
                "h": tokens.hash_token(token),
                "ttl": RESET_TTL_SECONDS,
            },
        ).first()
        if row is None:
            return resposta
        audit.record(
            conn,
            "auth.recuperacao_solicitada",
            object_type="usuario",
            object_id=row.user_id,
            request_id=_request_id(request),
        )
        link = f"{settings.app_base_url.rstrip('/')}/redefinir-senha#token={token}"
        # Fila na mesma transação (P13): a resposta não depende do SMTP; envio logo em seguida.
        mensagem = email_fila.enfileirar(
            conn,
            settings,
            Message(
                to=row.email,
                subject="VirtusGov — redefinição de senha",
                body=(
                    f"Olá, {row.display_name}.\n\n"
                    "Recebemos um pedido para redefinir a sua senha no VirtusGov Intelligence.\n"
                    f"Use o link abaixo em até 30 minutos:\n\n{link}\n\n"
                    "Se você não fez este pedido, ignore esta mensagem."
                ),
            ),
            "redefinicao_senha",
        )
    tarefas.add_task(
        email_fila.enviar, engine_of(request), settings, _mailer(request), ids=[mensagem]
    )
    return resposta


@router.post("/auth/redefinicao", status_code=status.HTTP_204_NO_CONTENT, summary="Redefinir senha")
def redefinir_senha(body: RedefinicaoIn, request: Request) -> Response:
    enforce_rate_limit(request, "redefinicao.ip", client_ip(request), limit=20, window_seconds=3600)
    try:
        passwords.validate_policy(body.nova_senha)
    except passwords.PasswordPolicyError as exc:
        raise ApiError(422, str(exc), code="senha_fraca") from exc
    with anonymous_tx(request) as conn:
        user_id = conn.execute(
            text("SELECT core.consume_password_reset(:h, :p)"),
            {"h": tokens.hash_token(body.token), "p": passwords.hash_password(body.nova_senha)},
        ).scalar()
        if user_id is None:
            raise ApiError(400, "Link inválido ou expirado.", code="token_invalido")
        audit.record(
            conn,
            "auth.senha_redefinida",
            object_type="usuario",
            object_id=user_id,
            request_id=_request_id(request),
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/auth/senha", status_code=status.HTTP_204_NO_CONTENT, summary="Trocar senha")
def trocar_senha(
    body: TrocaSenhaIn,
    request: Request,
    info: Annotated[SessionInfo, Depends(auth(allow_mfa_setup=True))],
) -> Response:
    enforce_rate_limit(request, "senha.usuario", str(info.user_id), limit=5, window_seconds=900)
    with anonymous_tx(request) as conn:
        cred = conn.execute(
            text("SELECT * FROM core.auth_credentials(:e)"), {"e": info.email}
        ).first()
    if cred is None or not passwords.verify_password(cred.password_hash, body.senha_atual):
        raise ApiError(400, "Senha atual incorreta.", code="senha_atual_incorreta")
    try:
        passwords.validate_policy(body.nova_senha, email=info.email)
    except passwords.PasswordPolicyError as exc:
        raise ApiError(422, str(exc), code="senha_fraca") from exc
    with session_tx(request, info) as conn:
        changed = conn.execute(
            text("SELECT core.change_own_password(:s, :old, :new)"),
            {
                "s": info.session_id,
                "old": cred.password_hash,
                "new": passwords.hash_password(body.nova_senha),
            },
        ).scalar()
        if not changed:
            raise ApiError(409, "A senha foi alterada por outra sessão. Tente novamente.")
        audit.record(
            conn,
            "auth.senha_alterada",
            actor=info.user_id,
            object_type="usuario",
            object_id=info.user_id,
            request_id=_request_id(request),
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------ MFA (TOTP)


@router.post(
    "/auth/mfa/configurar", response_model=MfaConfiguracaoOut, summary="Iniciar configuração de MFA"
)
def configurar_mfa(
    request: Request,
    info: Annotated[SessionInfo, Depends(auth(allow_mfa_setup=True))],
) -> MfaConfiguracaoOut:
    key = _mfa_key(settings_of(request))
    if info.mfa_enabled:
        raise ApiError(409, "A verificação em duas etapas já está ativa.")
    secret = totp.generate_secret()
    with session_tx(request, info) as conn:
        ok = conn.execute(
            text("SELECT core.set_own_mfa_secret(:s)"),
            {"s": crypto.encrypt(key, secret, aad=info.user_id.bytes)},
        ).scalar()
        if not ok:
            raise ApiError(409, "A verificação em duas etapas já está ativa.")
    return MfaConfiguracaoOut(
        otpauth_uri=totp.provisioning_uri(secret, info.email),
        segredo=base64.b32encode(secret).decode("ascii").rstrip("="),
    )


def _verificar_codigo(conn: Connection, request: Request, info: SessionInfo, code: str) -> None:
    key = _mfa_key(settings_of(request))
    row = conn.execute(text("SELECT * FROM core.get_own_mfa()")).first()
    if row is None or row.secret is None:
        raise ApiError(409, "Configure a verificação em duas etapas primeiro.")
    try:
        secret = crypto.decrypt(key, row.secret, aad=info.user_id.bytes)
    except crypto.DecryptionError as exc:
        raise ApiError(500, "Não foi possível validar o código.") from exc
    step = totp.verify(secret, code)
    if (
        step is None
        or not conn.execute(text("SELECT core.use_own_mfa_step(:p)"), {"p": step}).scalar()
    ):
        raise ApiError(400, "Código inválido ou já utilizado.", code="codigo_invalido")


@router.post("/auth/mfa/ativar", response_model=SessaoOut, summary="Confirmar e ativar MFA")
def ativar_mfa(
    body: CodigoIn,
    request: Request,
    info: Annotated[SessionInfo, Depends(auth(allow_mfa_setup=True))],
) -> SessaoOut:
    enforce_rate_limit(request, "mfa.usuario", str(info.user_id), limit=5, window_seconds=300)
    with session_tx(request, info) as conn:
        _verificar_codigo(conn, request, info, body.codigo)
        conn.execute(text("SELECT core.enable_own_mfa()"))
        conn.execute(text("SELECT core.mark_session_mfa_verified(:s)"), {"s": info.session_id})
        audit.record(
            conn,
            "auth.mfa_ativado",
            actor=info.user_id,
            object_type="usuario",
            object_id=info.user_id,
            request_id=_request_id(request),
        )
        updated = replace(info, mfa_enabled=True, mfa_verified=True)
        return build_sessao(conn, updated, settings_of(request))


@router.post("/auth/mfa/verificar", response_model=SessaoOut, summary="Verificar código no login")
def verificar_mfa(
    body: CodigoIn,
    request: Request,
    info: Annotated[SessionInfo, Depends(auth(allow_mfa_pending=True, allow_mfa_setup=True))],
) -> SessaoOut:
    if not info.mfa_enabled:
        raise ApiError(409, "A verificação em duas etapas não está ativa.")
    enforce_rate_limit(request, "mfa.usuario", str(info.user_id), limit=5, window_seconds=300)
    with session_tx(request, info) as conn:
        _verificar_codigo(conn, request, info, body.codigo)
        conn.execute(text("SELECT core.mark_session_mfa_verified(:s)"), {"s": info.session_id})
        audit.record(
            conn,
            "auth.mfa_verificado",
            actor=info.user_id,
            object_type="sessao",
            object_id=info.session_id,
            request_id=_request_id(request),
        )
        updated = replace(info, mfa_verified=True)
        return build_sessao(conn, updated, settings_of(request))


# ------------------------------------------------------------------ MFA: códigos de recuperação


@router.get(
    "/auth/mfa/codigos-recuperacao",
    response_model=CodigosRecuperacaoStatus,
    summary="Quantos códigos de recuperação restam",
)
def status_codigos_recuperacao(
    request: Request, info: Annotated[SessionInfo, Depends(auth())]
) -> CodigosRecuperacaoStatus:
    with session_tx(request, info) as conn:
        row = conn.execute(text("SELECT * FROM core.own_recovery_codes_status()")).one()
    return CodigosRecuperacaoStatus(restantes=row.restantes, gerados_em=row.gerados_em)


@router.post(
    "/auth/mfa/codigos-recuperacao",
    response_model=CodigosRecuperacaoOut,
    summary="Gerar novos códigos de recuperação (invalida os anteriores)",
)
def gerar_codigos_recuperacao(
    body: GerarCodigosIn, request: Request, info: Annotated[SessionInfo, Depends(auth())]
) -> CodigosRecuperacaoOut:
    if not info.mfa_enabled:
        raise ApiError(409, "Ative a verificação em duas etapas primeiro.", code="mfa_inativo")
    key = _mfa_key(settings_of(request))
    enforce_rate_limit(request, "senha.usuario", str(info.user_id), limit=5, window_seconds=900)
    with anonymous_tx(request) as conn:
        cred = conn.execute(
            text("SELECT * FROM core.auth_credentials(:e)"), {"e": info.email}
        ).first()
    if cred is None or not passwords.verify_password(cred.password_hash, body.senha_atual):
        raise ApiError(400, "Senha atual incorreta.", code="senha_atual_incorreta")
    codigos = recuperacao.gerar()
    hashes = [recuperacao.hash_codigo(key, info.user_id, c.replace("-", "")) for c in codigos]
    with session_tx(request, info) as conn:
        gravados = conn.execute(
            text("SELECT core.set_own_recovery_codes(:h)"), {"h": hashes}
        ).scalar()
        if not gravados:
            raise ApiError(409, "Ative a verificação em duas etapas primeiro.", code="mfa_inativo")
        audit.record(
            conn,
            "auth.mfa_codigos_gerados",
            actor=info.user_id,
            object_type="usuario",
            object_id=info.user_id,
            request_id=_request_id(request),
            metadata={"quantidade": len(codigos)},
        )
    return CodigosRecuperacaoOut(codigos=codigos, gerados_em=datetime.now(UTC))


@router.post(
    "/auth/mfa/recuperar",
    response_model=SessaoOut,
    summary="Concluir o login com um código de recuperação (uso único)",
)
def recuperar_mfa(
    body: CodigoRecuperacaoIn,
    request: Request,
    info: Annotated[SessionInfo, Depends(auth(allow_mfa_pending=True, allow_mfa_setup=True))],
) -> SessaoOut:
    if not info.mfa_enabled:
        raise ApiError(409, "A verificação em duas etapas não está ativa.")
    enforce_rate_limit(request, "mfa.usuario", str(info.user_id), limit=5, window_seconds=300)
    key = _mfa_key(settings_of(request))
    codigo = recuperacao.normalizar(body.codigo)
    with session_tx(request, info) as conn:
        usado = (
            codigo is not None
            and conn.execute(
                text("SELECT core.use_own_recovery_code(:h)"),
                {"h": recuperacao.hash_codigo(key, info.user_id, codigo)},
            ).scalar()
        )
        if not usado:
            raise ApiError(400, "Código inválido ou já utilizado.", code="codigo_invalido")
        conn.execute(text("SELECT core.mark_session_mfa_verified(:s)"), {"s": info.session_id})
        restantes = conn.execute(text("SELECT restantes FROM core.own_recovery_codes_status()"))
        audit.record(
            conn,
            "auth.mfa_recuperacao_usada",
            actor=info.user_id,
            object_type="sessao",
            object_id=info.session_id,
            request_id=_request_id(request),
            metadata={"restantes": restantes.scalar()},
        )
        updated = replace(info, mfa_verified=True)
        return build_sessao(conn, updated, settings_of(request))
