"""Organização ativa: membros, convites e trilha de auditoria. O tenant vem da sessão."""

import uuid
from datetime import datetime, timedelta
from typing import Annotated, Any, Literal

import psycopg
from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response, status
from pydantic import BaseModel
from sqlalchemy import Connection, text
from sqlalchemy.exc import DBAPIError, IntegrityError

from virtusgov import audit, email_fila
from virtusgov.api.context import (
    SessionInfo,
    anonymous_tx,
    auth,
    client_ip,
    enforce_rate_limit,
    engine_of,
    require_permission,
    resolve_session,
    session_tx,
    set_context,
    settings_of,
)
from virtusgov.api.errors import ApiError
from virtusgov.api.pagination import MAX_LIMIT, decode_cursor, encode_cursor
from virtusgov.api.schemas import Email, Entrada, Papel, SenhaEntrada
from virtusgov.ids import new_id
from virtusgov.mail import Mailer, Message
from virtusgov.security import passwords, tokens

router = APIRouter(tags=["organização"])
INVITE_TTL = timedelta(days=7)

OrgSession = Annotated[SessionInfo, Depends(auth(require_org=True))]


def _rid(request: Request) -> str | None:
    rid: str | None = getattr(request.state, "request_id", None)
    return rid


# ------------------------------------------------------------------ membros


class MembroOut(BaseModel):
    usuario_id: uuid.UUID
    nome: str
    email: str
    papel: str
    status: str
    desde: datetime


class MembroPatch(Entrada):
    papel: Papel | None = None
    status: Literal["ativo", "suspenso"] | None = None


@router.get("/organizacao/membros", response_model=list[MembroOut], summary="Listar membros")
def listar_membros(request: Request, info: OrgSession) -> list[MembroOut]:
    with session_tx(request, info) as conn:
        require_permission(conn, "membros.ler")
        rows = conn.execute(
            text(
                """
                SELECT u.id, u.display_name, u.email_normalized, m.role, m.status, m.created_at
                  FROM core.memberships m JOIN core.users u ON u.id = m.user_id
                 WHERE m.organization_id = core.current_org_id()
                 ORDER BY u.display_name
                """
            )
        ).all()
    return [
        MembroOut(
            usuario_id=r.id,
            nome=r.display_name,
            email=r.email_normalized,
            papel=r.role,
            status=r.status,
            desde=r.created_at,
        )
        for r in rows
    ]


@router.patch(
    "/organizacao/membros/{usuario_id}", response_model=MembroOut, summary="Alterar membro"
)
def alterar_membro(
    usuario_id: uuid.UUID, body: MembroPatch, request: Request, info: OrgSession
) -> MembroOut:
    if body.papel is None and body.status is None:
        raise ApiError(422, "Informe o papel ou o status.")
    try:
        with session_tx(request, info) as conn:
            require_permission(conn, "membros.gerenciar")
            row = conn.execute(
                text(
                    """
                    UPDATE core.memberships
                       SET role = COALESCE(:papel, role), status = COALESCE(:status, status),
                           updated_at = now()
                     WHERE organization_id = core.current_org_id() AND user_id = :u
                    RETURNING user_id, role, status, created_at
                    """
                ),
                {"papel": body.papel, "status": body.status, "u": usuario_id},
            ).first()
            if row is None:
                raise ApiError(404, "Membro não encontrado.")
            user = conn.execute(
                text("SELECT display_name, email_normalized FROM core.users WHERE id = :u"),
                {"u": usuario_id},
            ).one()
            audit.record(
                conn,
                "membro.alterado",
                actor=info.user_id,
                organization=info.organization_id,
                object_type="usuario",
                object_id=usuario_id,
                request_id=_rid(request),
                metadata={"papel": row.role, "status": row.status},
            )
    except DBAPIError as exc:
        if isinstance(exc.orig, psycopg.errors.CheckViolation):
            raise ApiError(
                409,
                "A organização precisa de ao menos um administrador ativo.",
                code="ultimo_admin",
            ) from exc
        raise
    return MembroOut(
        usuario_id=row.user_id,
        nome=user.display_name,
        email=user.email_normalized,
        papel=row.role,
        status=row.status,
        desde=row.created_at,
    )


# ------------------------------------------------------------------ convites


class ConviteIn(Entrada):
    email: Email
    papel: Papel


class ConviteOut(BaseModel):
    id: uuid.UUID
    email: str
    papel: str
    expira_em: datetime
    criado_em: datetime


def _mailer(request: Request) -> Mailer:
    mailer: Mailer = request.app.state.mailer
    return mailer


def criar_convite(
    conn: Connection,
    request: Request,
    tarefas: BackgroundTasks,
    *,
    org_id: uuid.UUID,
    inviter: uuid.UUID,
    email: str,
    papel: str,
) -> ConviteOut:
    """Cria convite (o chamador já validou permissão via contexto/RLS) e enfileira o link na
    mesma transação; o envio é tentado logo após a resposta e reenviado pelo worker (P13)."""
    settings = settings_of(request)
    conn.execute(
        text(
            """
            UPDATE core.invitations SET revoked_at = now()
             WHERE organization_id = :o AND email_normalized = :e
               AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at <= now()
            """
        ),
        {"o": org_id, "e": email},
    )
    token = tokens.new_token()
    invite_id = new_id()
    try:
        with conn.begin_nested():
            row = conn.execute(
                text(
                    """
                    INSERT INTO core.invitations
                        (id, organization_id, email_normalized, role, token_hash, invited_by,
                         expires_at)
                    VALUES (:id, :o, :e, :r, :h, :by, now() + make_interval(secs => :ttl))
                    RETURNING id, email_normalized, role, expires_at, created_at
                    """
                ),
                {
                    "id": invite_id,
                    "o": org_id,
                    "e": email,
                    "r": papel,
                    "h": tokens.hash_token(token),
                    "by": inviter,
                    "ttl": INVITE_TTL.total_seconds(),
                },
            ).one()
    except IntegrityError as exc:
        raise ApiError(409, "Já existe um convite pendente para este e-mail.") from exc
    except DBAPIError as exc:
        if isinstance(exc.orig, psycopg.errors.InsufficientPrivilege):
            raise ApiError(403, "Você não tem permissão para esta ação.") from exc
        raise
    org_name = conn.execute(
        text("SELECT name FROM core.organizations WHERE id = :o"), {"o": org_id}
    ).scalar_one()
    link = f"{settings.app_base_url.rstrip('/')}/convite#token={token}"
    mensagem = email_fila.enfileirar(
        conn,
        settings,
        Message(
            to=email,
            subject=f"VirtusGov — convite para {org_name}",
            body=(
                f"Você foi convidado(a) para acessar {org_name} no VirtusGov Intelligence.\n\n"
                f"Para aceitar, use o link abaixo em até 7 dias:\n\n{link}\n\n"
                "Se você não esperava este convite, ignore esta mensagem."
            ),
        ),
        "convite",
    )
    tarefas.add_task(
        email_fila.enviar, engine_of(request), settings, _mailer(request), ids=[mensagem]
    )
    return ConviteOut(
        id=row.id,
        email=row.email_normalized,
        papel=row.role,
        expira_em=row.expires_at,
        criado_em=row.created_at,
    )


@router.post(
    "/organizacao/convites",
    response_model=ConviteOut,
    status_code=status.HTTP_201_CREATED,
    summary="Convidar pessoa",
)
def convidar(
    body: ConviteIn, request: Request, info: OrgSession, tarefas: BackgroundTasks
) -> ConviteOut:
    with session_tx(request, info) as conn:
        require_permission(conn, "convites.gerenciar")
        if info.organization_id is None:  # garantido por auth(require_org=True)
            raise ApiError(403, "Selecione uma organização.")
        out = criar_convite(
            conn,
            request,
            tarefas,
            org_id=info.organization_id,
            inviter=info.user_id,
            email=body.email,
            papel=body.papel,
        )
        audit.record(
            conn,
            "convite.criado",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="convite",
            object_id=out.id,
            request_id=_rid(request),
            metadata={"papel": body.papel},
        )
    return out


@router.get("/organizacao/convites", response_model=list[ConviteOut], summary="Convites pendentes")
def listar_convites(request: Request, info: OrgSession) -> list[ConviteOut]:
    with session_tx(request, info) as conn:
        require_permission(conn, "convites.gerenciar")
        rows = conn.execute(
            text(
                """
                SELECT id, email_normalized, role, expires_at, created_at FROM core.invitations
                 WHERE organization_id = core.current_org_id()
                   AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
                 ORDER BY created_at DESC
                """
            )
        ).all()
    return [
        ConviteOut(
            id=r.id,
            email=r.email_normalized,
            papel=r.role,
            expira_em=r.expires_at,
            criado_em=r.created_at,
        )
        for r in rows
    ]


@router.delete(
    "/organizacao/convites/{convite_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revogar convite",
)
def revogar_convite(convite_id: uuid.UUID, request: Request, info: OrgSession) -> Response:
    with session_tx(request, info) as conn:
        require_permission(conn, "convites.gerenciar")
        done = conn.execute(
            text(
                """
                UPDATE core.invitations SET revoked_at = now()
                 WHERE id = :id AND organization_id = core.current_org_id()
                   AND accepted_at IS NULL AND revoked_at IS NULL
                RETURNING id
                """
            ),
            {"id": convite_id},
        ).first()
        if done is None:
            raise ApiError(404, "Convite não encontrado.")
        audit.record(
            conn,
            "convite.revogado",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="convite",
            object_id=convite_id,
            request_id=_rid(request),
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class AceiteIn(Entrada):
    token: str
    nome: str | None = None
    senha: SenhaEntrada | None = None


class AceiteOut(BaseModel):
    organizacao_id: uuid.UUID
    conta_criada: bool


@router.post("/convites/aceitar", response_model=AceiteOut, summary="Aceitar convite")
def aceitar_convite(body: AceiteIn, request: Request) -> AceiteOut:
    enforce_rate_limit(request, "convite.ip", client_ip(request), limit=20, window_seconds=3600)
    if not 20 <= len(body.token) <= 100:
        raise ApiError(400, "Convite inválido ou expirado.", code="convite_invalido")
    session = resolve_session(request)
    password_hash = None
    if body.senha is not None:
        try:
            passwords.validate_policy(body.senha)
        except passwords.PasswordPolicyError as exc:
            raise ApiError(422, str(exc), code="senha_fraca") from exc
        password_hash = passwords.hash_password(body.senha)
    nome = body.nome.strip() if body.nome else None
    if nome is not None and not 2 <= len(nome) <= 120:
        raise ApiError(422, "Informe um nome entre 2 e 120 caracteres.")
    new_user = new_id()
    with anonymous_tx(request) as conn:
        row = conn.execute(
            text("SELECT * FROM core.accept_invitation(:h, :nu, :n, :p, :auth)"),
            {
                "h": tokens.hash_token(body.token),
                "nu": new_user,
                "n": nome,
                "p": password_hash,
                "auth": session.user_id if session else None,
            },
        ).one()
        if row.result == "ok":
            set_context(conn, user=row.user_id, organization=row.organization_id)
            audit.record(
                conn,
                "convite.aceito",
                actor=row.user_id,
                organization=row.organization_id,
                object_type="usuario",
                object_id=row.user_id,
                request_id=_rid(request),
            )
    match row.result:
        case "ok":
            return AceiteOut(
                organizacao_id=row.organization_id, conta_criada=row.user_id == new_user
            )
        case "login_necessario":
            raise ApiError(
                409, "Entre com a sua conta para aceitar este convite.", code="login_necessario"
            )
        case "dados_necessarios":
            raise ApiError(
                422, "Informe nome e senha para criar a sua conta.", code="dados_necessarios"
            )
        case _:
            raise ApiError(400, "Convite inválido ou expirado.", code="convite_invalido")


# ------------------------------------------------------------------ auditoria


class EventoOut(BaseModel):
    id: uuid.UUID
    ocorrido_em: datetime
    acao: str
    usuario_id: uuid.UUID | None
    objeto_tipo: str | None
    objeto_id: str | None
    metadados: dict[str, Any]


class PaginaEventos(BaseModel):
    items: list[EventoOut]
    next_cursor: str | None


@router.get("/organizacao/auditoria", response_model=PaginaEventos, summary="Trilha de auditoria")
def auditoria(
    request: Request,
    info: OrgSession,
    limit: Annotated[int, Query(ge=1, le=MAX_LIMIT)] = 50,
    cursor: str | None = None,
) -> PaginaEventos:
    after = decode_cursor(cursor)
    with session_tx(request, info) as conn:
        require_permission(conn, "auditoria.ler")
        rows = conn.execute(
            text(
                """
                SELECT id, occurred_at, action, actor_user_id, object_type, object_id, metadata
                  FROM audit.events
                 WHERE organization_id = core.current_org_id()
                   AND (CAST(:t AS timestamptz) IS NULL OR (occurred_at, id) < (:t, :i))
                 ORDER BY occurred_at DESC, id DESC
                 LIMIT :lim
                """
            ),
            {"t": after[0] if after else None, "i": after[1] if after else None, "lim": limit + 1},
        ).all()
    items = [
        EventoOut(
            id=r.id,
            ocorrido_em=r.occurred_at,
            acao=r.action,
            usuario_id=r.actor_user_id,
            objeto_tipo=r.object_type,
            objeto_id=r.object_id,
            metadados=r.metadata,
        )
        for r in rows[:limit]
    ]
    next_cursor = (
        encode_cursor(rows[limit - 1].occurred_at, rows[limit - 1].id)
        if len(rows) > limit
        else None
    )
    return PaginaEventos(items=items, next_cursor=next_cursor)
