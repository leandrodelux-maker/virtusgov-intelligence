"""Administração da plataforma (global, auditada). Exige usuário admin com MFA verificado."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from virtusgov import audit
from virtusgov.api.context import SessionInfo, auth, session_tx
from virtusgov.api.errors import ApiError
from virtusgov.api.routes.organizacao import ConviteIn, ConviteOut, criar_convite
from virtusgov.api.schemas import Entrada, TipoOrganizacao
from virtusgov.documentos import PADRAO_CNPJ
from virtusgov.ids import new_id

router = APIRouter(prefix="/admin", tags=["administração da plataforma"])
AdminSession = Annotated[SessionInfo, Depends(auth(platform_admin=True))]


def _rid(request: Request) -> str | None:
    rid: str | None = getattr(request.state, "request_id", None)
    return rid


class NovaOrganizacaoIn(Entrada):
    nome: Annotated[str, Field(min_length=3, max_length=200)]
    tipo: TipoOrganizacao
    slug: Annotated[str, Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=80)]
    cnpj: Annotated[str | None, Field(pattern=PADRAO_CNPJ)] = None
    municipio_ibge: Annotated[str | None, Field(pattern=r"^[0-9]{7}$")] = None


class OrganizacaoOut(BaseModel):
    id: uuid.UUID
    nome: str
    tipo: str
    slug: str
    cnpj: str | None
    municipio_ibge: str | None
    status: str
    criada_em: datetime


class StatusUsuarioIn(Entrada):
    status: Literal["ativo", "bloqueado"]


class UsuarioPlataformaOut(BaseModel):
    id: uuid.UUID
    email: str
    nome: str
    status: str
    admin_plataforma: bool
    mfa_ativo: bool
    ultimo_acesso: datetime | None
    criado_em: datetime
    organizacoes_ativas: int


@router.get("/organizacoes", response_model=list[OrganizacaoOut], summary="Listar organizações")
def listar(request: Request, info: AdminSession) -> list[OrganizacaoOut]:
    with session_tx(request, info, platform_admin=True) as conn:
        rows = conn.execute(
            text(
                "SELECT id, name, type, slug, cnpj, municipality_code_ibge, status, created_at "
                "FROM core.organizations ORDER BY name"
            )
        ).all()
    return [
        OrganizacaoOut(
            id=r.id,
            nome=r.name,
            tipo=r.type,
            slug=r.slug,
            cnpj=r.cnpj,
            municipio_ibge=r.municipality_code_ibge,
            status=r.status,
            criada_em=r.created_at,
        )
        for r in rows
    ]


@router.post(
    "/organizacoes",
    response_model=OrganizacaoOut,
    status_code=status.HTTP_201_CREATED,
    summary="Cadastrar organização",
)
def criar(body: NovaOrganizacaoIn, request: Request, info: AdminSession) -> OrganizacaoOut:
    try:
        with session_tx(request, info, platform_admin=True) as conn:
            row = conn.execute(
                text(
                    """
                    INSERT INTO core.organizations
                        (id, name, type, slug, cnpj, municipality_code_ibge)
                    VALUES (:id, :n, :t, :s, :c, :m)
                    RETURNING id, name, type, slug, cnpj, municipality_code_ibge, status,
                              created_at
                    """
                ),
                {
                    "id": new_id(),
                    "n": body.nome.strip(),
                    "t": body.tipo,
                    "s": body.slug,
                    "c": body.cnpj,
                    "m": body.municipio_ibge,
                },
            ).one()
            audit.record(
                conn,
                "admin.organizacao_criada",
                actor=info.user_id,
                object_type="organizacao",
                object_id=row.id,
                request_id=_rid(request),
                metadata={"slug": row.slug},
            )
    except IntegrityError as exc:
        raise ApiError(409, "Já existe uma organização com este identificador (slug).") from exc
    return OrganizacaoOut(
        id=row.id,
        nome=row.name,
        tipo=row.type,
        slug=row.slug,
        cnpj=row.cnpj,
        municipio_ibge=row.municipality_code_ibge,
        status=row.status,
        criada_em=row.created_at,
    )


@router.post(
    "/organizacoes/{organizacao_id}/convites",
    response_model=ConviteOut,
    status_code=status.HTTP_201_CREATED,
    summary="Convidar administrador inicial",
)
def convidar(
    organizacao_id: uuid.UUID,
    body: ConviteIn,
    request: Request,
    info: AdminSession,
    tarefas: BackgroundTasks,
) -> ConviteOut:
    with session_tx(request, info, platform_admin=True) as conn:
        exists = conn.execute(
            text("SELECT 1 FROM core.organizations WHERE id = :o AND status = 'ativa'"),
            {"o": organizacao_id},
        ).first()
        if exists is None:
            raise ApiError(404, "Organização não encontrada.")
        out = criar_convite(
            conn,
            request,
            tarefas,
            org_id=organizacao_id,
            inviter=info.user_id,
            email=body.email,
            papel=body.papel,
        )
        audit.record(
            conn,
            "admin.convite_criado",
            actor=info.user_id,
            object_type="convite",
            object_id=out.id,
            request_id=_rid(request),
            metadata={"organizacao_id": str(organizacao_id), "papel": body.papel},
        )
    return out


@router.get(
    "/usuarios",
    response_model=list[UsuarioPlataformaOut],
    summary="Listar usuários (paginação por e-mail: passe `apos` = último e-mail recebido)",
)
def listar_usuarios(
    request: Request,
    info: AdminSession,
    busca: Annotated[str | None, Query(min_length=2, max_length=120)] = None,
    apos: Annotated[str | None, Query(max_length=320)] = None,
    limite: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[UsuarioPlataformaOut]:
    with session_tx(request, info, platform_admin=True) as conn:
        rows = conn.execute(
            text(
                """
                SELECT u.id, u.email_normalized, u.display_name, u.status, u.is_platform_admin,
                       u.mfa_enabled_at IS NOT NULL AS mfa_ativo, u.last_login_at, u.created_at,
                       (SELECT count(*) FROM core.memberships m
                         WHERE m.user_id = u.id AND m.status = 'ativo') AS organizacoes
                  FROM core.users u
                 WHERE (CAST(:b AS text) IS NULL
                        OR strpos(u.email_normalized, lower(:b)) > 0
                        OR strpos(lower(u.display_name), lower(:b)) > 0)
                   AND (CAST(:apos AS text) IS NULL OR u.email_normalized > :apos)
                 ORDER BY u.email_normalized
                 LIMIT :l
                """
            ),
            {"b": busca, "apos": apos, "l": limite},
        ).all()
    return [
        UsuarioPlataformaOut(
            id=r.id,
            email=r.email_normalized,
            nome=r.display_name,
            status=r.status,
            admin_plataforma=r.is_platform_admin,
            mfa_ativo=r.mfa_ativo,
            ultimo_acesso=r.last_login_at,
            criado_em=r.created_at,
            organizacoes_ativas=r.organizacoes,
        )
        for r in rows
    ]


@router.patch(
    "/usuarios/{usuario_id}/status",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Bloquear ou reativar usuário",
)
def alterar_status(
    usuario_id: uuid.UUID, body: StatusUsuarioIn, request: Request, info: AdminSession
) -> Response:
    if usuario_id == info.user_id:
        raise ApiError(409, "Você não pode alterar o próprio status.")
    with session_tx(request, info, platform_admin=True) as conn:
        ok = conn.execute(
            text("SELECT core.admin_set_user_status(:u, :s)"), {"u": usuario_id, "s": body.status}
        ).scalar()
        if not ok:
            raise ApiError(404, "Usuário não encontrado.")
        audit.record(
            conn,
            "admin.usuario_status",
            actor=info.user_id,
            object_type="usuario",
            object_id=usuario_id,
            request_id=_rid(request),
            metadata={"status": body.status},
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/usuarios/{usuario_id}/mfa/redefinir",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Redefinir MFA de um usuário",
)
def redefinir_mfa(usuario_id: uuid.UUID, request: Request, info: AdminSession) -> Response:
    with session_tx(request, info, platform_admin=True) as conn:
        ok = conn.execute(text("SELECT core.admin_reset_mfa(:u)"), {"u": usuario_id}).scalar()
        if not ok:
            raise ApiError(404, "Usuário não encontrado.")
        audit.record(
            conn,
            "admin.mfa_redefinido",
            actor=info.user_id,
            object_type="usuario",
            object_id=usuario_id,
            request_id=_rid(request),
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
