"""Buscas salvas da organização ativa (workspace.saved_searches, RLS FORCE)."""

import json
import uuid
from datetime import datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import text

from virtusgov import audit
from virtusgov.api.context import SessionInfo, auth, require_permission, session_tx
from virtusgov.api.errors import ApiError
from virtusgov.api.schemas import Entrada
from virtusgov.ids import new_id

router = APIRouter(prefix="/buscas-salvas", tags=["buscas salvas"])
OrgSession = Annotated[SessionInfo, Depends(auth(require_org=True))]
Modulo = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{1,40}$")]


class BuscaIn(Entrada):
    nome: Annotated[str, Field(min_length=1, max_length=120)]
    modulo: Modulo
    filtros: dict[str, Any] = Field(default_factory=dict)


class BuscaPatch(Entrada):
    nome: Annotated[str | None, Field(min_length=1, max_length=120)] = None
    filtros: dict[str, Any] | None = None


class BuscaOut(BaseModel):
    id: uuid.UUID
    nome: str
    modulo: str
    filtros: dict[str, Any]
    criado_por: uuid.UUID
    criada_em: datetime


def _out(r: Any) -> BuscaOut:
    return BuscaOut(
        id=r.id,
        nome=r.name,
        modulo=r.module,
        filtros=r.filters,
        criado_por=r.created_by,
        criada_em=r.created_at,
    )


def _filters_json(filtros: dict[str, Any]) -> str:
    raw = json.dumps(filtros, ensure_ascii=False)
    if len(raw.encode()) > 8000:
        raise ApiError(422, "Filtros muito grandes.")
    return raw


def _rid(request: Request) -> str | None:
    rid: str | None = getattr(request.state, "request_id", None)
    return rid


def _audit(conn: Any, request: Request, info: SessionInfo, acao: str, busca_id: uuid.UUID) -> None:
    audit.record(
        conn,
        acao,
        actor=info.user_id,
        organization=info.organization_id,
        object_type="busca_salva",
        object_id=busca_id,
        request_id=_rid(request),
    )


@router.get("", response_model=list[BuscaOut], summary="Listar buscas salvas")
def listar(
    request: Request, info: OrgSession, modulo: Annotated[str | None, Query(max_length=41)] = None
) -> list[BuscaOut]:
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text(
                """
                SELECT id, name, module, filters, created_by, created_at
                  FROM workspace.saved_searches
                 WHERE organization_id = core.current_org_id()
                   AND (CAST(:m AS text) IS NULL OR module = :m)
                 ORDER BY created_at DESC, id DESC LIMIT 200
                """
            ),
            {"m": modulo},
        ).all()
    return [_out(r) for r in rows]


@router.post(
    "", response_model=BuscaOut, status_code=status.HTTP_201_CREATED, summary="Salvar busca"
)
def criar(body: BuscaIn, request: Request, info: OrgSession) -> BuscaOut:
    with session_tx(request, info) as conn:
        require_permission(conn, "buscas.gerenciar")
        row = conn.execute(
            text(
                """
                INSERT INTO workspace.saved_searches
                    (id, organization_id, created_by, name, module, filters)
                VALUES (:id, core.current_org_id(), core.current_user_id(), :n, :m,
                        CAST(:f AS jsonb))
                RETURNING id, name, module, filters, created_by, created_at
                """
            ),
            {
                "id": new_id(),
                "n": body.nome.strip(),
                "m": body.modulo,
                "f": _filters_json(body.filtros),
            },
        ).one()
        _audit(conn, request, info, "busca_salva.criada", row.id)
    return _out(row)


@router.patch("/{busca_id}", response_model=BuscaOut, summary="Alterar busca salva")
def alterar(busca_id: uuid.UUID, body: BuscaPatch, request: Request, info: OrgSession) -> BuscaOut:
    with session_tx(request, info) as conn:
        require_permission(conn, "buscas.gerenciar")
        row = conn.execute(
            text(
                """
                UPDATE workspace.saved_searches
                   SET name = COALESCE(:n, name),
                       filters = COALESCE(CAST(:f AS jsonb), filters), updated_at = now()
                 WHERE id = :id
                RETURNING id, name, module, filters, created_by, created_at
                """
            ),
            {
                "id": busca_id,
                "n": body.nome.strip() if body.nome else None,
                "f": _filters_json(body.filtros) if body.filtros is not None else None,
            },
        ).first()
    if row is None:
        raise ApiError(404, "Busca salva não encontrada.")
    return _out(row)


@router.delete("/{busca_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Remover busca")
def remover(busca_id: uuid.UUID, request: Request, info: OrgSession) -> Response:
    with session_tx(request, info) as conn:
        require_permission(conn, "buscas.gerenciar")
        done = conn.execute(
            text("DELETE FROM workspace.saved_searches WHERE id = :id RETURNING id"),
            {"id": busca_id},
        ).first()
        if done is None:
            raise ApiError(404, "Busca salva não encontrada.")
        _audit(conn, request, info, "busca_salva.removida", busca_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
