"""Importação autorizada de arquivos oficiais (staging → validação → relatório → revisão)."""

import hashlib
import json
import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

import psycopg
from fastapi import APIRouter, Depends, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import Connection, text
from sqlalchemy.exc import DBAPIError

from virtusgov import audit, importacao
from virtusgov.api.context import SessionInfo, auth, require_permission, session_tx, settings_of
from virtusgov.api.errors import ApiError
from virtusgov.api.routes.dossies import _ler_corpo, verificar_antivirus
from virtusgov.api.schemas import Entrada
from virtusgov.ids import new_id
from virtusgov.security.uploads import sanitize_filename

router = APIRouter(prefix="/importacoes", tags=["importações"])
OrgSessao = Annotated[SessionInfo, Depends(auth(require_org=True))]


class Lote(BaseModel):
    id: uuid.UUID
    fonte: str
    modelo: str
    arquivo: str
    sha256: str
    codificacao: str
    colunas: list[str]
    mapeamento: dict[str, str] | None
    status: str
    linhas: int
    erros: int
    duplicadas: int
    criado_em: datetime
    revisado_em: datetime | None
    nota_revisao: str | None


class LinhaOut(BaseModel):
    linha: int
    dados: dict[str, Any]
    erros: list[dict[str, str]]
    duplicada: bool


class RelatorioImportacao(Lote):
    campos_do_modelo: dict[str, dict[str, Any]]
    amostra_problemas: list[LinhaOut]


class MapeamentoIn(Entrada):
    mapeamento: dict[str, Annotated[str, Field(max_length=200)]]


class RevisaoIn(Entrada):
    decisao: Literal["aprovar", "rejeitar"]
    nota: Annotated[str | None, Field(max_length=2000)] = None


def _rid(request: Request) -> str | None:
    rid: str | None = getattr(request.state, "request_id", None)
    return rid


def _lote(conn: Connection, lote_id: uuid.UUID) -> Any:
    r = conn.execute(
        text("SELECT * FROM workspace.import_batches WHERE id = :i"), {"i": lote_id}
    ).first()
    if r is None:
        raise ApiError(404, "Lote de importação não encontrado.")
    return r


def _out(r: Any) -> dict[str, Any]:
    return {
        "id": r.id,
        "fonte": r.source_code,
        "modelo": r.template,
        "arquivo": r.file_name,
        "sha256": bytes(r.file_sha256).hex(),
        "codificacao": r.encoding,
        "colunas": r.columns,
        "mapeamento": r.mapping,
        "status": r.status,
        "linhas": r.row_count,
        "erros": r.error_count,
        "duplicadas": r.duplicate_count,
        "criado_em": r.created_at,
        "revisado_em": r.reviewed_at,
        "nota_revisao": r.review_note,
    }


@router.post(
    "",
    response_model=Lote,
    status_code=status.HTTP_201_CREATED,
    summary="Enviar arquivo CSV oficial (corpo binário)",
    openapi_extra={
        "requestBody": {
            "content": {"text/csv": {"schema": {"type": "string", "format": "binary"}}},
            "required": True,
        }
    },
)
async def enviar(
    request: Request,
    info: OrgSessao,
    modelo: Annotated[str, Query(pattern=r"^[a-z_]{3,60}$")],
    fonte: Annotated[str, Query(max_length=60)],
    nome: Annotated[str, Query(min_length=1, max_length=255)],
) -> Lote:
    spec = importacao.MODELOS.get(modelo)
    if spec is None or fonte not in spec["fontes"]:
        raise ApiError(
            422, "Modelo ou fonte não permitidos para importação.", code="origem_invalida"
        )
    data = await _ler_corpo(request, settings_of(request).upload_max_bytes)
    verificar_antivirus(request, data, "importacao")
    try:
        arquivo = importacao.ler_csv(data)
    except importacao.ArquivoInvalido as exc:
        raise ApiError(422, str(exc), code="arquivo_malformado") from exc
    try:
        with session_tx(request, info) as conn:
            require_permission(conn, "buscas.gerenciar")
            lote_id = new_id()
            r = conn.execute(
                text(
                    """
                INSERT INTO workspace.import_batches (id, organization_id, source_code, template,
                    file_name, file_sha256, encoding, delimiter, columns, row_count, created_by)
                VALUES (:id, core.current_org_id(), :f, :m, :n, :h, :enc, :d, CAST(:cols AS jsonb),
                        :rows, core.current_user_id())
                RETURNING *
                """
                ),
                {
                    "id": lote_id,
                    "f": fonte,
                    "m": modelo,
                    "n": sanitize_filename(nome),
                    "h": hashlib.sha256(data).digest(),
                    "enc": arquivo.codificacao,
                    "d": arquivo.delimitador,
                    "cols": json.dumps(arquivo.colunas, ensure_ascii=False),
                    "rows": len(arquivo.linhas),
                },
            ).one()
            conn.execute(
                text(
                    """
                INSERT INTO workspace.import_rows (id, organization_id, batch_id, row_number, raw)
                SELECT gen_random_uuid(), core.current_org_id(), :b, (x->>'n')::int, x->'raw'
                  FROM jsonb_array_elements(CAST(:linhas AS jsonb)) x
                """
                ),
                {
                    "b": lote_id,
                    "linhas": json.dumps(
                        [{"n": i, "raw": ln} for i, ln in enumerate(arquivo.linhas, start=2)],
                        ensure_ascii=False,
                    ),
                },
            )
            audit.record(
                conn,
                "importacao.recebida",
                actor=info.user_id,
                organization=info.organization_id,
                object_type="lote",
                object_id=lote_id,
                request_id=_rid(request),
                metadata={"fonte": fonte, "modelo": modelo, "linhas": len(arquivo.linhas)},
            )
    except DBAPIError as exc:
        if isinstance(exc.orig, psycopg.errors.UniqueViolation):
            raise ApiError(
                409, "Este arquivo já foi importado para este modelo.", code="arquivo_repetido"
            ) from exc
        raise
    return Lote(**_out(r))


@router.put("/{lote_id}/mapeamento", response_model=RelatorioImportacao, summary="Mapear e validar")
def mapear(
    lote_id: uuid.UUID, body: MapeamentoIn, request: Request, info: OrgSessao
) -> RelatorioImportacao:
    with session_tx(request, info) as conn:
        require_permission(conn, "buscas.gerenciar")
        lote = _lote(conn, lote_id)
        if lote.status in ("aprovado", "rejeitado"):
            raise ApiError(409, "Lote já revisado; envie um novo arquivo.")
        rows = conn.execute(
            text(
                "SELECT row_number, raw FROM workspace.import_rows "
                "WHERE batch_id = :b ORDER BY row_number"
            ),
            {"b": lote_id},
        ).all()
        arquivo = importacao.Arquivo(
            lote.encoding, lote.delimiter, list(lote.columns), [dict(r.raw) for r in rows]
        )
        try:
            linhas = importacao.validar(arquivo, lote.template, body.mapeamento)
        except importacao.MapeamentoInvalido as exc:
            raise ApiError(422, str(exc), code="mapeamento_invalido") from exc
        aprovadas = set(
            conn.execute(
                text(
                    """
            SELECT r.natural_key FROM workspace.import_rows r
              JOIN workspace.import_batches b ON b.id = r.batch_id
             WHERE b.status = 'aprovado' AND b.template = :t AND r.natural_key IS NOT NULL
            """
                ),
                {"t": lote.template},
            ).scalars()
        )
        for ln in linhas:
            ln.duplicada = ln.duplicada or (ln.chave in aprovadas)
            conn.execute(
                text(
                    """
                UPDATE workspace.import_rows SET normalized = CAST(:n AS jsonb),
                       errors = CAST(:e AS jsonb), natural_key = :k, duplicate = :d
                 WHERE batch_id = :b AND row_number = :rn
                """
                ),
                {
                    "n": json.dumps(ln.normalizado, ensure_ascii=False),
                    "e": json.dumps(ln.erros, ensure_ascii=False),
                    "k": ln.chave,
                    "d": ln.duplicada,
                    "b": lote_id,
                    "rn": ln.numero,
                },
            )
        erros = sum(1 for ln in linhas if ln.erros)
        dups = sum(1 for ln in linhas if ln.duplicada)
        conn.execute(
            text(
                "UPDATE workspace.import_batches SET mapping = CAST(:m AS jsonb), status = :s, "
                "error_count = :e, duplicate_count = :d WHERE id = :b"
            ),
            {
                "m": json.dumps(body.mapeamento, ensure_ascii=False),
                "s": "com_erros" if erros else "validado",
                "e": erros,
                "d": dups,
                "b": lote_id,
            },
        )
        return _relatorio(conn, lote_id)


def _relatorio(conn: Connection, lote_id: uuid.UUID) -> RelatorioImportacao:
    lote = _lote(conn, lote_id)
    problemas = conn.execute(
        text(
            """
        SELECT row_number, raw, errors, duplicate FROM workspace.import_rows
         WHERE batch_id = :b AND (jsonb_array_length(errors) > 0 OR duplicate)
         ORDER BY row_number LIMIT 50
        """
        ),
        {"b": lote_id},
    ).all()
    spec = importacao.MODELOS[lote.template]
    return RelatorioImportacao(
        **_out(lote),
        campos_do_modelo={c: {"tipo": t, "obrigatorio": o} for c, (t, o) in spec["campos"].items()},
        amostra_problemas=[
            LinhaOut(linha=p.row_number, dados=p.raw, erros=p.errors, duplicada=p.duplicate)
            for p in problemas
        ],
    )


@router.get("", response_model=list[Lote], summary="Lotes de importação")
def listar(request: Request, info: OrgSessao) -> list[Lote]:
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text("SELECT * FROM workspace.import_batches ORDER BY created_at DESC LIMIT 100")
        ).all()
    return [Lote(**_out(r)) for r in rows]


@router.get("/{lote_id}", response_model=RelatorioImportacao, summary="Relatório do lote")
def relatorio(lote_id: uuid.UUID, request: Request, info: OrgSessao) -> RelatorioImportacao:
    with session_tx(request, info) as conn:
        return _relatorio(conn, lote_id)


@router.post("/{lote_id}/revisao", response_model=Lote, summary="Aprovar ou rejeitar (revisão)")
def revisar(lote_id: uuid.UUID, body: RevisaoIn, request: Request, info: OrgSessao) -> Lote:
    with session_tx(request, info) as conn:
        require_permission(conn, "membros.gerenciar")  # revisão: administrador da organização
        lote = _lote(conn, lote_id)
        if lote.status not in ("validado", "com_erros"):
            raise ApiError(409, "Mapeie e valide o lote antes da revisão.")
        if body.decisao == "aprovar" and lote.error_count:
            raise ApiError(
                409,
                "Lote com erros não pode ser aprovado; corrija o arquivo.",
                code="lote_com_erros",
            )
        r = conn.execute(
            text(
                """
            UPDATE workspace.import_batches SET status = :s, reviewed_by = core.current_user_id(),
                   reviewed_at = now(), review_note = :n
             WHERE id = :b RETURNING *
            """
            ),
            {
                "s": "aprovado" if body.decisao == "aprovar" else "rejeitado",
                "n": body.nota,
                "b": lote_id,
            },
        ).one()
        audit.record(
            conn,
            f"importacao.{r.status}",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="lote",
            object_id=lote_id,
            request_id=_rid(request),
            metadata={"duplicadas": r.duplicate_count},
        )
    return Lote(**_out(r))
