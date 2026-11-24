"""Dossiês digitais de recursos: documentos versionados, plano de trabalho, matriz de
elegibilidade, lançamentos de execução e conciliação manual — e relatório com ressalvas.

Princípios: tenant somente da sessão (RLS + FKs compostas); nenhuma autorização automática de
despesa; "confirmado documentalmente" exige documento de evidência; pagamento federal, crédito
conciliado e lançamentos locais são grandezas distintas — saldo nunca é inferido.
"""

import hashlib
import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Any, Literal

import psycopg
from fastapi import APIRouter, Depends, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import Connection, text
from sqlalchemy.exc import DBAPIError

from virtusgov import audit
from virtusgov.api.context import SessionInfo, auth, require_permission, session_tx, settings_of
from virtusgov.api.errors import ApiError
from virtusgov.api.schemas import Entrada
from virtusgov.documentos import PADRAO_CNPJ
from virtusgov.exports import csv_bytes
from virtusgov.ia import indexacao
from virtusgov.ids import new_id
from virtusgov.logging import get_logger
from virtusgov.security import antivirus, uploads
from virtusgov.storage import LocalStorage, StorageProvider

log = get_logger(__name__)
router = APIRouter(prefix="/dossies", tags=["dossiês"])
OrgSessao = Annotated[SessionInfo, Depends(auth(require_org=True))]

TipoDocumento = Literal[
    "proposta",
    "plano_trabalho",
    "parecer",
    "portaria",
    "cib",
    "extrato_bancario",
    "comprovante",
    "contrato",
    "relatorio",
    "norma",
    "outro",
]
StatusElegibilidade = Literal[
    "confirmado_documentalmente", "condicionado", "incompativel", "nao_verificado"
]
Dinheiro = Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=2)]


def _rid(request: Request) -> str | None:
    rid: str | None = getattr(request.state, "request_id", None)
    return rid


def _storage(request: Request) -> StorageProvider:
    storage: StorageProvider | None = getattr(request.app.state, "storage", None)
    return storage or LocalStorage(settings_of(request).storage_root)


def _escrever(conn: Connection) -> None:
    """Escrita exige papel com permissão de dados (leitor só consulta)."""
    require_permission(conn, "buscas.gerenciar")


def _db_error(exc: DBAPIError) -> ApiError:
    if isinstance(exc.orig, psycopg.errors.CheckViolation):
        return ApiError(422, "Os dados violam uma regra do dossiê (verifique evidências e datas).")
    if isinstance(exc.orig, psycopg.errors.ForeignKeyViolation):
        return ApiError(404, "Registro relacionado não encontrado nesta organização.")
    if isinstance(exc.orig, psycopg.errors.InsufficientPrivilege):
        return ApiError(403, "Você não tem permissão para esta ação.")
    if isinstance(exc.orig, psycopg.errors.UniqueViolation):
        return ApiError(409, "Registro já existente.")
    raise exc


def _dossie(conn: Connection, dossie_id: uuid.UUID) -> Any:
    row = conn.execute(
        text("SELECT * FROM workspace.dossiers WHERE id = :d"), {"d": dossie_id}
    ).first()
    if row is None:
        raise ApiError(404, "Dossiê não encontrado.")
    return row


# ------------------------------------------------------------------ modelos


class DossieIn(Entrada):
    titulo: Annotated[str, Field(min_length=3, max_length=200)]
    emenda_id: uuid.UUID | None = None
    ano: Annotated[int | None, Field(ge=1990, le=2100)] = None
    cnpj_favorecido: Annotated[str | None, Field(pattern=PADRAO_CNPJ)] = None


class DossieOut(BaseModel):
    id: uuid.UUID
    titulo: str
    emenda_id: uuid.UUID | None
    ano: int | None
    cnpj_favorecido: str | None
    status: str
    criado_em: datetime


class DocumentoIn(Entrada):
    tipo: TipoDocumento
    titulo: Annotated[str, Field(min_length=2, max_length=200)]
    retencao_ate: date | None = None


class VersaoOut(BaseModel):
    versao: int
    nome_original: str
    tipo_mime: str
    tamanho_bytes: int
    sha256: str
    enviado_em: datetime


class DocumentoDossieOut(BaseModel):
    id: uuid.UUID
    tipo: str
    titulo: str
    versao_atual: int
    retencao_ate: date | None
    versoes: list[VersaoOut] = []


class PlanoIn(Entrada):
    objeto: Annotated[str, Field(min_length=3, max_length=4000)]
    estrategias: Annotated[str | None, Field(max_length=8000)] = None
    vigencia_inicio: date | None = None
    vigencia_fim: date | None = None
    status_aprovacao: Literal[
        "nao_informado", "em_elaboracao", "submetido", "aprovado", "rejeitado"
    ] = "nao_informado"
    documento_evidencia_id: uuid.UUID | None = None


class MetaIn(Entrada):
    descricao: Annotated[str, Field(min_length=3, max_length=2000)]
    indicador: Annotated[str | None, Field(max_length=500)] = None
    meta: Annotated[str | None, Field(max_length=200)] = None


class ItemIn(Entrada):
    elemento: Annotated[str | None, Field(pattern=r"^[0-9]([.][0-9]{1,2}){0,4}$")] = None
    descricao: Annotated[str, Field(min_length=3, max_length=1000)]
    valor_autorizado: Annotated[Decimal | None, Field(ge=0, max_digits=18, decimal_places=2)] = None


class ElegibilidadeIn(Entrada):
    despesa: Annotated[str, Field(min_length=3, max_length=500)]
    elemento: Annotated[str | None, Field(max_length=20)] = None
    status: StatusElegibilidade
    justificativa: Annotated[str, Field(min_length=10, max_length=4000)]
    documento_evidencia_id: uuid.UUID | None = None
    referencia: Annotated[str | None, Field(max_length=500)] = None


class LancamentoIn(Entrada):
    data: date
    descricao: Annotated[str, Field(min_length=3, max_length=500)]
    tipo: Literal["credito", "debito"]
    valor: Dinheiro
    documento_id: uuid.UUID | None = None


class ConciliacaoIn(Entrada):
    lancamento_id: uuid.UUID
    documento_financeiro: Annotated[str | None, Field(pattern=r"^[0-9A-Za-z]{10,40}$")] = None
    status: Literal["conciliado", "divergente"]
    nota: Annotated[str | None, Field(max_length=1000)] = None


class Criado(BaseModel):
    id: uuid.UUID


# ------------------------------------------------------------------ dossiês


@router.post(
    "", response_model=DossieOut, status_code=status.HTTP_201_CREATED, summary="Criar dossiê"
)
def criar_dossie(body: DossieIn, request: Request, info: OrgSessao) -> DossieOut:
    try:
        with session_tx(request, info) as conn:
            _escrever(conn)
            r = conn.execute(
                text(
                    """
                    INSERT INTO workspace.dossiers (id, organization_id, title, amendment_id,
                        reference_year, beneficiary_cnpj, created_by)
                    VALUES (:id, core.current_org_id(), :t, :e, :a, :c, core.current_user_id())
                    RETURNING *
                    """
                ),
                {
                    "id": new_id(),
                    "t": body.titulo.strip(),
                    "e": body.emenda_id,
                    "a": body.ano,
                    "c": body.cnpj_favorecido,
                },
            ).one()
            audit.record(
                conn,
                "dossie.criado",
                actor=info.user_id,
                organization=info.organization_id,
                object_type="dossie",
                object_id=r.id,
                request_id=_rid(request),
            )
    except DBAPIError as exc:
        raise _db_error(exc) from exc
    return DossieOut(
        id=r.id,
        titulo=r.title,
        emenda_id=r.amendment_id,
        ano=r.reference_year,
        cnpj_favorecido=r.beneficiary_cnpj,
        status=r.status,
        criado_em=r.created_at,
    )


@router.get("", response_model=list[DossieOut], summary="Listar dossiês")
def listar_dossies(request: Request, info: OrgSessao) -> list[DossieOut]:
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text("SELECT * FROM workspace.dossiers ORDER BY created_at DESC LIMIT 200")
        ).all()
    return [
        DossieOut(
            id=r.id,
            titulo=r.title,
            emenda_id=r.amendment_id,
            ano=r.reference_year,
            cnpj_favorecido=r.beneficiary_cnpj,
            status=r.status,
            criado_em=r.created_at,
        )
        for r in rows
    ]


# ------------------------------------------------------------------ documentos e versões


def _documentos(conn: Connection, dossie_id: uuid.UUID) -> list[DocumentoDossieOut]:
    docs = conn.execute(
        text(
            "SELECT * FROM workspace.documents WHERE dossier_id = :d AND deleted_at IS NULL "
            "ORDER BY created_at"
        ),
        {"d": dossie_id},
    ).all()
    out = []
    for d in docs:
        versoes = conn.execute(
            text(
                "SELECT * FROM workspace.document_versions WHERE document_id = :d ORDER BY version"
            ),
            {"d": d.id},
        ).all()
        out.append(
            DocumentoDossieOut(
                id=d.id,
                tipo=d.kind,
                titulo=d.title,
                versao_atual=d.current_version,
                retencao_ate=d.retention_until,
                versoes=[
                    VersaoOut(
                        versao=v.version,
                        nome_original=v.original_name,
                        tipo_mime=v.mime_type,
                        tamanho_bytes=v.size_bytes,
                        sha256=bytes(v.sha256).hex(),
                        enviado_em=v.uploaded_at,
                    )
                    for v in versoes
                ],
            )
        )
    return out


@router.post(
    "/{dossie_id}/documentos",
    response_model=DocumentoDossieOut,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar documento",
)
def criar_documento(
    dossie_id: uuid.UUID, body: DocumentoIn, request: Request, info: OrgSessao
) -> DocumentoDossieOut:
    try:
        with session_tx(request, info) as conn:
            _escrever(conn)
            _dossie(conn, dossie_id)
            r = conn.execute(
                text(
                    """
                    INSERT INTO workspace.documents (id, organization_id, dossier_id, kind, title,
                        retention_until, created_by)
                    VALUES (:id, core.current_org_id(), :d, :k, :t, :ret, core.current_user_id())
                    RETURNING *
                    """
                ),
                {
                    "id": new_id(),
                    "d": dossie_id,
                    "k": body.tipo,
                    "t": body.titulo.strip(),
                    "ret": body.retencao_ate,
                },
            ).one()
    except DBAPIError as exc:
        raise _db_error(exc) from exc
    return DocumentoDossieOut(
        id=r.id, tipo=r.kind, titulo=r.title, versao_atual=0, retencao_ate=r.retention_until
    )


class ExclusaoDocumentoIn(Entrada):
    motivo: Annotated[str, Field(min_length=5, max_length=500)]


class ExclusaoDocumentoOut(BaseModel):
    excluido_em: datetime
    expurgo_a_partir_de: date = Field(
        description="Arquivos só são apagados depois da carência E do fim da retenção"
    )


@router.post(
    "/{dossie_id}/documentos/{documento_id}/excluir",
    response_model=ExclusaoDocumentoOut,
    summary="Excluir documento (lógico; expurgo só após carência e retenção)",
)
def excluir_documento(
    dossie_id: uuid.UUID,
    documento_id: uuid.UUID,
    body: ExclusaoDocumentoIn,
    request: Request,
    info: OrgSessao,
) -> ExclusaoDocumentoOut:
    carencia = settings_of(request).manutencao_carencia_dias
    with session_tx(request, info) as conn:
        _escrever(conn)
        doc = conn.execute(
            text(
                "SELECT * FROM workspace.documents WHERE id = :d AND dossier_id = :s "
                "AND deleted_at IS NULL FOR UPDATE"
            ),
            {"d": documento_id, "s": dossie_id},
        ).first()
        if doc is None:
            raise ApiError(404, "Documento não encontrado.")
        em_uso = conn.execute(
            text(
                """
                SELECT 1 FROM workspace.plans WHERE evidence_document_id = :d
                UNION ALL SELECT 1 FROM workspace.eligibility_reviews
                 WHERE evidence_document_id = :d
                UNION ALL SELECT 1 FROM workspace.execution_entries WHERE document_id = :d
                LIMIT 1
                """
            ),
            {"d": documento_id},
        ).first()
        if em_uso is not None:
            raise ApiError(
                409,
                "O documento é evidência do plano, da elegibilidade ou da execução; "
                "substitua a evidência antes de excluí-lo.",
                code="documento_em_uso",
            )
        excluido_em = conn.execute(
            text(
                "UPDATE workspace.documents SET deleted_at = now() WHERE id = :d "
                "RETURNING deleted_at"
            ),
            {"d": documento_id},
        ).scalar_one()
        audit.record(
            conn,
            "dossie.documento_excluido",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="documento",
            object_id=documento_id,
            request_id=getattr(request.state, "request_id", None),
            metadata={"motivo": body.motivo.strip(), "retencao_ate": str(doc.retention_until)},
        )
    expurgo = excluido_em.date() + timedelta(days=carencia + 1)
    if doc.retention_until is not None:
        expurgo = max(expurgo, doc.retention_until + timedelta(days=1))
    return ExclusaoDocumentoOut(excluido_em=excluido_em, expurgo_a_partir_de=expurgo)


def verificar_antivirus(request: Request, data: bytes, contexto: str) -> None:
    """P17: sem CLAMAV_HOST não há varredura; com ele, arquivo só entra se o clamd aprovar."""
    settings = settings_of(request)
    if not settings.clamav_host:
        return
    try:
        antivirus.Clamd(settings.clamav_host, settings.clamav_port).verificar(data)
    except antivirus.Infectado as exc:
        log.warning("upload_bloqueado_antivirus", contexto=contexto, assinatura=exc.assinatura)
        raise ApiError(
            422, "O arquivo foi bloqueado pelo antivírus.", code="arquivo_infectado"
        ) from exc
    except antivirus.AntivirusIndisponivel as exc:
        log.error("antivirus_indisponivel", contexto=contexto, erro=str(exc))
        raise ApiError(
            503,
            "A verificação antivírus está indisponível; tente novamente em instantes.",
            code="antivirus_indisponivel",
        ) from exc


async def _ler_corpo(request: Request, limite: int) -> bytes:
    declarado = request.headers.get("content-length")
    if declarado and declarado.isdigit() and int(declarado) > limite:
        raise ApiError(413, f"Arquivo acima do limite de {limite // (1024 * 1024)} MB.")
    partes: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > limite:
            raise ApiError(413, f"Arquivo acima do limite de {limite // (1024 * 1024)} MB.")
        partes.append(chunk)
    return b"".join(partes)


@router.post(
    "/{dossie_id}/documentos/{documento_id}/versoes",
    response_model=VersaoOut,
    status_code=status.HTTP_201_CREATED,
    summary="Enviar nova versão (corpo binário)",
    openapi_extra={
        "requestBody": {
            "content": {
                "application/octet-stream": {"schema": {"type": "string", "format": "binary"}}
            },
            "required": True,
        }
    },
)
async def enviar_versao(
    dossie_id: uuid.UUID,
    documento_id: uuid.UUID,
    request: Request,
    info: OrgSessao,
    nome: Annotated[str, Query(min_length=1, max_length=255)],
) -> VersaoOut:
    data = await _ler_corpo(request, settings_of(request).upload_max_bytes)
    nome_limpo = uploads.sanitize_filename(nome)
    try:
        mime = uploads.sniff(data, nome_limpo)
    except uploads.UploadRecusado as exc:
        raise ApiError(415, str(exc), code="arquivo_recusado") from exc
    if info.organization_id is None:
        raise ApiError(403, "Selecione uma organização.")
    verificar_antivirus(request, data, "documento")
    with session_tx(request, info) as conn:
        _escrever(conn)
        doc = conn.execute(
            text(
                "SELECT * FROM workspace.documents WHERE id = :d AND dossier_id = :s "
                "AND deleted_at IS NULL FOR UPDATE"
            ),
            {"d": documento_id, "s": dossie_id},
        ).first()
        if doc is None:
            raise ApiError(404, "Documento não encontrado.")
        storage = _storage(request)
        key = storage.save(info.organization_id, data)
        try:
            versao = doc.current_version + 1
            r = conn.execute(
                text(
                    """
                    INSERT INTO workspace.document_versions (id, organization_id, document_id,
                        version,
                        storage_key, original_name, mime_type, size_bytes, sha256, uploaded_by)
                    VALUES (:id, core.current_org_id(), :d, :v, :k, :n, :m, :s, :h,
                            core.current_user_id())
                    RETURNING *
                    """
                ),
                {
                    "id": new_id(),
                    "d": documento_id,
                    "v": versao,
                    "k": key,
                    "n": nome_limpo,
                    "m": mime,
                    "s": len(data),
                    "h": hashlib.sha256(data).digest(),
                },
            ).one()
            conn.execute(
                text("UPDATE workspace.documents SET current_version = :v WHERE id = :d"),
                {"v": versao, "d": documento_id},
            )
            # Texto por página para o assistente (falha de extração vira lacuna, não erro).
            indexacao.indexar_versao(
                conn, document_id=documento_id, version=versao, data=data, mime=mime
            )
        except Exception:
            # Banco recusou (ex.: limite do plano): o arquivo não pode ficar órfão.
            storage.delete(info.organization_id, key)
            raise
        audit.record(
            conn,
            "documento.versao_enviada",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="documento",
            object_id=documento_id,
            request_id=_rid(request),
            metadata={"versao": versao, "sha256": bytes(r.sha256).hex(), "tamanho": len(data)},
        )
    return VersaoOut(
        versao=r.version,
        nome_original=r.original_name,
        tipo_mime=r.mime_type,
        tamanho_bytes=r.size_bytes,
        sha256=bytes(r.sha256).hex(),
        enviado_em=r.uploaded_at,
    )


@router.get(
    "/{dossie_id}/documentos/{documento_id}/versoes/{versao}/arquivo",
    response_class=Response,
    summary="Baixar versão (autorizado)",
)
def baixar_versao(
    dossie_id: uuid.UUID, documento_id: uuid.UUID, versao: int, request: Request, info: OrgSessao
) -> Response:
    if info.organization_id is None:
        raise ApiError(403, "Selecione uma organização.")
    with session_tx(request, info) as conn:
        v = conn.execute(
            text(
                """
                SELECT v.* FROM workspace.document_versions v
                  JOIN workspace.documents d ON d.id = v.document_id
                 WHERE v.document_id = :d AND v.version = :v AND d.dossier_id = :s
                """
            ),
            {"d": documento_id, "v": versao, "s": dossie_id},
        ).first()
        if v is None:
            raise ApiError(404, "Arquivo não encontrado.")
        audit.record(
            conn,
            "documento.baixado",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="documento",
            object_id=documento_id,
            request_id=_rid(request),
            metadata={"versao": versao},
        )
    data = _storage(request).read(info.organization_id, v.storage_key)
    if hashlib.sha256(data).digest() != bytes(v.sha256):
        raise ApiError(500, "Integridade do arquivo não confirmada; contate o suporte.")
    nome_ascii = v.original_name.encode("ascii", "replace").decode().replace('"', "_")
    return Response(
        content=data,
        media_type=v.mime_type,
        headers={
            "Content-Disposition": f'attachment; filename="{nome_ascii}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


# ------------------------------------------------------------------ plano de trabalho


@router.put("/{dossie_id}/plano", response_model=Criado, summary="Registrar plano de trabalho")
def salvar_plano(dossie_id: uuid.UUID, body: PlanoIn, request: Request, info: OrgSessao) -> Criado:
    try:
        with session_tx(request, info) as conn:
            _escrever(conn)
            _dossie(conn, dossie_id)
            r = conn.execute(
                text(
                    """
                    INSERT INTO workspace.plans (id, organization_id, dossier_id, object,
                        strategies,
                        validity_start, validity_end, approval_status, evidence_document_id,
                        created_by)
                    VALUES (:id, core.current_org_id(), :d, :o, :e, :vi, :vf, :st, :ev,
                            core.current_user_id())
                    ON CONFLICT (organization_id, dossier_id) DO UPDATE SET
                        object = EXCLUDED.object, strategies = EXCLUDED.strategies,
                        validity_start = EXCLUDED.validity_start,
                        validity_end = EXCLUDED.validity_end,
                        approval_status = EXCLUDED.approval_status,
                        evidence_document_id = EXCLUDED.evidence_document_id, updated_at = now()
                    RETURNING id
                    """
                ),
                {
                    "id": new_id(),
                    "d": dossie_id,
                    "o": body.objeto,
                    "e": body.estrategias,
                    "vi": body.vigencia_inicio,
                    "vf": body.vigencia_fim,
                    "st": body.status_aprovacao,
                    "ev": body.documento_evidencia_id,
                },
            ).one()
            audit.record(
                conn,
                "plano.salvo",
                actor=info.user_id,
                organization=info.organization_id,
                object_type="plano",
                object_id=r.id,
                request_id=_rid(request),
                metadata={"status": body.status_aprovacao},
            )
    except DBAPIError as exc:
        raise _db_error(exc) from exc
    return Criado(id=r.id)


def _plano_id(conn: Connection, dossie_id: uuid.UUID) -> uuid.UUID:
    pid = conn.execute(
        text("SELECT id FROM workspace.plans WHERE dossier_id = :d"), {"d": dossie_id}
    ).scalar()
    if pid is None:
        raise ApiError(409, "Registre o plano de trabalho antes de metas e itens.")
    return uuid.UUID(str(pid))


@router.post(
    "/{dossie_id}/plano/metas",
    response_model=Criado,
    status_code=status.HTTP_201_CREATED,
    summary="Adicionar meta",
)
def adicionar_meta(dossie_id: uuid.UUID, body: MetaIn, request: Request, info: OrgSessao) -> Criado:
    with session_tx(request, info) as conn:
        _escrever(conn)
        novo = new_id()
        conn.execute(
            text(
                "INSERT INTO workspace.plan_goals (id, organization_id, plan_id, description, "
                "indicator, target) VALUES (:id, core.current_org_id(), :p, :d, :i, :t)"
            ),
            {
                "id": novo,
                "p": _plano_id(conn, dossie_id),
                "d": body.descricao,
                "i": body.indicador,
                "t": body.meta,
            },
        )
    return Criado(id=novo)


@router.post(
    "/{dossie_id}/plano/itens",
    response_model=Criado,
    status_code=status.HTTP_201_CREATED,
    summary="Adicionar elemento de despesa",
)
def adicionar_item(dossie_id: uuid.UUID, body: ItemIn, request: Request, info: OrgSessao) -> Criado:
    with session_tx(request, info) as conn:
        _escrever(conn)
        novo = new_id()
        conn.execute(
            text(
                "INSERT INTO workspace.plan_expense_items (id, organization_id, plan_id, "
                "element_code, description, authorized_amount) VALUES "
                "(:id, core.current_org_id(), :p, :e, :d, :v)"
            ),
            {
                "id": novo,
                "p": _plano_id(conn, dossie_id),
                "e": body.elemento,
                "d": body.descricao,
                "v": body.valor_autorizado,
            },
        )
    return Criado(id=novo)


# ------------------------------------------------------------------ elegibilidade


@router.post(
    "/{dossie_id}/elegibilidade",
    response_model=Criado,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar revisão de elegibilidade",
)
def revisar_elegibilidade(
    dossie_id: uuid.UUID, body: ElegibilidadeIn, request: Request, info: OrgSessao
) -> Criado:
    if body.status == "confirmado_documentalmente" and body.documento_evidencia_id is None:
        raise ApiError(
            422,
            "Confirmação documental exige um documento de evidência anexado "
            "(ex.: plano de trabalho aprovado). Use 'condicionado' ou "
            "'não verificado' enquanto não houver evidência.",
            code="evidencia_obrigatoria",
        )
    try:
        with session_tx(request, info) as conn:
            _escrever(conn)
            _dossie(conn, dossie_id)
            if body.documento_evidencia_id is not None:
                versoes = conn.execute(
                    text(
                        "SELECT current_version FROM workspace.documents WHERE id = :d "
                        "AND dossier_id = :s"
                    ),
                    {"d": body.documento_evidencia_id, "s": dossie_id},
                ).scalar()
                if not versoes:
                    raise ApiError(
                        422,
                        "O documento de evidência precisa ter arquivo enviado.",
                        code="evidencia_obrigatoria",
                    )
            novo = new_id()
            conn.execute(
                text(
                    """
                    INSERT INTO workspace.eligibility_reviews (id, organization_id, dossier_id,
                        expense_description, element_code, status, justification,
                        evidence_document_id, source_reference, reviewer_id)
                    VALUES (:id, core.current_org_id(), :d, :desp, :el, :st, :j, :ev, :ref,
                            core.current_user_id())
                    """
                ),
                {
                    "id": novo,
                    "d": dossie_id,
                    "desp": body.despesa,
                    "el": body.elemento,
                    "st": body.status,
                    "j": body.justificativa,
                    "ev": body.documento_evidencia_id,
                    "ref": body.referencia,
                },
            )
            audit.record(
                conn,
                "elegibilidade.revisada",
                actor=info.user_id,
                organization=info.organization_id,
                object_type="dossie",
                object_id=dossie_id,
                request_id=_rid(request),
                metadata={"status": body.status},
            )
    except DBAPIError as exc:
        raise _db_error(exc) from exc
    return Criado(id=novo)


# ------------------------------------------------------------------ execução e conciliação


@router.post(
    "/{dossie_id}/lancamentos",
    response_model=Criado,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar lançamento local",
)
def lancar(dossie_id: uuid.UUID, body: LancamentoIn, request: Request, info: OrgSessao) -> Criado:
    try:
        with session_tx(request, info) as conn:
            _escrever(conn)
            _dossie(conn, dossie_id)
            novo = new_id()
            conn.execute(
                text(
                    "INSERT INTO workspace.execution_entries (id, organization_id, dossier_id, "
                    "entry_date, description, kind, amount, document_id, created_by) VALUES "
                    "(:id, core.current_org_id(), :d, :dt, :desc, :k, :v, :doc, "
                    "core.current_user_id())"
                ),
                {
                    "id": novo,
                    "d": dossie_id,
                    "dt": body.data,
                    "desc": body.descricao,
                    "k": body.tipo,
                    "v": body.valor,
                    "doc": body.documento_id,
                },
            )
    except DBAPIError as exc:
        raise _db_error(exc) from exc
    return Criado(id=novo)


@router.post(
    "/{dossie_id}/conciliacoes",
    response_model=Criado,
    status_code=status.HTTP_201_CREATED,
    summary="Conciliar lançamento (manual)",
)
def conciliar(
    dossie_id: uuid.UUID, body: ConciliacaoIn, request: Request, info: OrgSessao
) -> Criado:
    try:
        with session_tx(request, info) as conn:
            _escrever(conn)
            _dossie(conn, dossie_id)
            novo = new_id()
            conn.execute(
                text(
                    "INSERT INTO workspace.reconciliations (id, organization_id, dossier_id, "
                    "execution_entry_id, financial_document_code, status, note, reconciled_by) "
                    "VALUES (:id, core.current_org_id(), :d, :l, :f, :st, :n, "
                    "core.current_user_id())"
                ),
                {
                    "id": novo,
                    "d": dossie_id,
                    "l": body.lancamento_id,
                    "f": body.documento_financeiro.upper() if body.documento_financeiro else None,
                    "st": body.status,
                    "n": body.nota,
                },
            )
            audit.record(
                conn,
                "conciliacao.registrada",
                actor=info.user_id,
                organization=info.organization_id,
                object_type="dossie",
                object_id=dossie_id,
                request_id=_rid(request),
                metadata={"status": body.status},
            )
    except DBAPIError as exc:
        raise _db_error(exc) from exc
    return Criado(id=novo)


# ------------------------------------------------------------------ relatório com ressalvas


class ItemMatriz(BaseModel):
    despesa: str
    elemento: str | None
    status: str
    justificativa: str
    tem_evidencia: bool
    revisado_em: datetime


class Valores(BaseModel):
    pagamento_federal: Decimal | None
    creditos_conciliados: Decimal | None
    creditos_registrados: Decimal | None
    debitos_registrados: Decimal | None
    observacao: str = (
        "Valores independentes: pagamento federal (CGU), créditos conciliados e "
        "lançamentos locais não são somados nem usados para inferir saldo."
    )


class Relatorio(BaseModel):
    dossie: DossieOut
    plano_status: str
    documentos: list[DocumentoDossieOut]
    matriz: list[ItemMatriz]
    valores: Valores
    ressalvas: list[str]


def _relatorio(conn: Connection, dossie_id: uuid.UUID) -> Relatorio:
    d = _dossie(conn, dossie_id)
    plano = conn.execute(
        text(
            "SELECT approval_status, evidence_document_id FROM workspace.plans "
            "WHERE dossier_id = :d"
        ),
        {"d": dossie_id},
    ).first()
    documentos = _documentos(conn, dossie_id)
    matriz = conn.execute(
        text(
            "SELECT * FROM workspace.eligibility_reviews WHERE dossier_id = :d ORDER BY reviewed_at"
        ),
        {"d": dossie_id},
    ).all()
    pago = None
    if d.amendment_id is not None:
        pago = conn.execute(
            text(
                """
                SELECT sum(f.amount) FROM public_data.financial_documents f
                 WHERE f.phase = 'pagamento'
                   AND (CAST(:c AS text) IS NULL OR f.favored_code = :c)
                   AND f.document_code IN (SELECT document_code FROM
                       public_data.amendment_documents WHERE amendment_id = :a)
                """
            ),
            {"a": d.amendment_id, "c": d.beneficiary_cnpj},
        ).scalar()
    sums = conn.execute(
        text(
            """
            SELECT sum(e.amount) FILTER (WHERE e.kind = 'credito') AS creditos,
                   sum(e.amount) FILTER (WHERE e.kind = 'debito') AS debitos,
                   sum(e.amount) FILTER (WHERE e.kind = 'credito' AND r.status = 'conciliado')
                       AS conciliados
              FROM workspace.execution_entries e
              LEFT JOIN workspace.reconciliations r ON r.execution_entry_id = e.id
             WHERE e.dossier_id = :d
            """
        ),
        {"d": dossie_id},
    ).one()

    ressalvas: list[str] = []
    plano_doc = [x for x in documentos if x.tipo == "plano_trabalho" and x.versao_atual > 0]
    if not plano_doc:
        ressalvas.append(
            "Plano de trabalho não anexado ao dossiê: a elegibilidade das despesas "
            "não pode ser confirmada documentalmente."
        )
    if plano is None:
        ressalvas.append("Plano de trabalho não registrado (objeto, metas e elementos de despesa).")
    elif plano.approval_status != "aprovado":
        ressalvas.append(
            f"Plano de trabalho com status '{plano.approval_status}', sem aprovação comprovada."
        )
    for m in matriz:
        if m.status != "confirmado_documentalmente":
            ressalvas.append(
                f"Despesa '{m.expense_description}': {m.status.replace('_', ' ')} — "
                "sem autorização documental confirmada."
            )
    if not any(x.tipo == "extrato_bancario" and x.versao_atual > 0 for x in documentos):
        ressalvas.append("Extrato bancário não anexado: crédito em conta não comprovado.")
    if sums.conciliados is None:
        ressalvas.append("Nenhum crédito conciliado com documento federal.")
    ressalvas.append("Saldo municipal não é inferido a partir de pagamentos federais.")
    ressalvas.append(
        "Este relatório é subsídio técnico e não substitui parecer jurídico ou contábil."
    )
    return Relatorio(
        dossie=DossieOut(
            id=d.id,
            titulo=d.title,
            emenda_id=d.amendment_id,
            ano=d.reference_year,
            cnpj_favorecido=d.beneficiary_cnpj,
            status=d.status,
            criado_em=d.created_at,
        ),
        plano_status=plano.approval_status if plano else "nao_registrado",
        documentos=documentos,
        matriz=[
            ItemMatriz(
                despesa=m.expense_description,
                elemento=m.element_code,
                status=m.status,
                justificativa=m.justification,
                tem_evidencia=m.evidence_document_id is not None,
                revisado_em=m.reviewed_at,
            )
            for m in matriz
        ],
        valores=Valores(
            pagamento_federal=pago,
            creditos_conciliados=sums.conciliados,
            creditos_registrados=sums.creditos,
            debitos_registrados=sums.debitos,
        ),
        ressalvas=ressalvas,
    )


@router.get("/{dossie_id}", response_model=Relatorio, summary="Dossiê completo")
def obter_dossie(dossie_id: uuid.UUID, request: Request, info: OrgSessao) -> Relatorio:
    with session_tx(request, info) as conn:
        return _relatorio(conn, dossie_id)


@router.get(
    "/{dossie_id}/relatorio.csv", response_class=Response, summary="Relatório com ressalvas (CSV)"
)
def relatorio_csv(dossie_id: uuid.UUID, request: Request, info: OrgSessao) -> Response:
    with session_tx(request, info) as conn:
        r = _relatorio(conn, dossie_id)
    linhas: list[list[Any]] = [["Ressalva", x, "", "", ""] for x in r.ressalvas]
    linhas += [
        ["Elegibilidade", m.despesa, m.status, m.justificativa, "Sim" if m.tem_evidencia else "Não"]
        for m in r.matriz
    ]
    linhas += [
        ["Valor", "Pagamento federal (CGU)", r.valores.pagamento_federal, "", ""],
        ["Valor", "Créditos conciliados", r.valores.creditos_conciliados, "", ""],
        ["Valor", "Créditos registrados", r.valores.creditos_registrados, "", ""],
        ["Valor", "Débitos registrados", r.valores.debitos_registrados, "", ""],
    ]
    return Response(
        content=csv_bytes(
            ["Seção", "Item", "Situação/Valor", "Justificativa", "Evidência"], linhas
        ),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="relatorio-dossie.csv"',
            "Cache-Control": "no-store",
        },
    )
