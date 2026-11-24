"""Administração SaaS (etapa 14).

- Plataforma: planos, plano/status das organizações (com uso), faturas manuais (BRL),
  solicitações de onboarding e execução de encerramento.
- Organização: assinatura e uso, faturas, marca, checklist de implantação, exportação dos
  próprios dados (ZIP) e pedido de encerramento.
- Publicações: rascunho (projeção explícita) → revisão → aprovação por outra pessoa.
- Portal público (sem login): só projeções publicadas; nenhum documento privado.
Limites dos planos são aplicados no banco (triggers, SQLSTATE VG001 → 409 limite_do_plano).
"""

import hashlib
import io
import json
import uuid
import zipfile
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Annotated, Any, BinaryIO, Literal

import psycopg
from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import Connection, Engine, text
from sqlalchemy.exc import DBAPIError

from virtusgov import audit
from virtusgov.api.context import (
    SessionInfo,
    anonymous_tx,
    auth,
    client_ip,
    enforce_rate_limit,
    engine_of,
    require_permission,
    session_tx,
    set_context,
)
from virtusgov.api.errors import ApiError
from virtusgov.api.middleware import LATENCIAS, p95
from virtusgov.api.routes.dossies import _relatorio as relatorio_dossie
from virtusgov.api.routes.dossies import _storage, verificar_antivirus
from virtusgov.api.routes.organizacao import criar_convite
from virtusgov.api.schemas import Email, Entrada, TipoOrganizacao
from virtusgov.documentos import normalizar_cnpj
from virtusgov.ids import new_id
from virtusgov.logging import get_logger
from virtusgov.security import uploads
from virtusgov.storage import StorageProvider

log = get_logger(__name__)
admin_router = APIRouter(prefix="/admin", tags=["administração SaaS"])
org_router = APIRouter(prefix="/organizacao", tags=["organização (conta)"])
pub_router = APIRouter(prefix="/publicacoes", tags=["portal público (gestão)"])
publico_router = APIRouter(prefix="/publico", tags=["portal público"])
onboarding_router = APIRouter(prefix="/onboarding", tags=["onboarding"])

AdminSessao = Annotated[SessionInfo, Depends(auth(platform_admin=True))]
OrgSessao = Annotated[SessionInfo, Depends(auth(require_org=True))]
LOGO_MAX = 256 * 1024
EXPORTACAO_MAX = 200 * 1024 * 1024
DIAS_MINIMOS_ENCERRAMENTO = 90  # política inicial, a confirmar com o encarregado (P6)


def _rid(request: Request) -> str | None:
    rid: str | None = getattr(request.state, "request_id", None)
    return rid


# ================================================================== modelos


class PlanoComercial(BaseModel):
    codigo: Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{2,30}$")]
    nome: Annotated[str, Field(min_length=3, max_length=80)]
    descricao: Annotated[str | None, Field(max_length=500)] = None
    max_membros: Annotated[int, Field(ge=1, le=100000)]
    max_dossies: Annotated[int, Field(ge=0, le=1000000)]
    max_armazenamento_mb: Annotated[int, Field(ge=0, le=10_000_000)]
    max_assinaturas_alerta: Annotated[int, Field(ge=0, le=100000)]
    max_orcamento_ia_usd: Annotated[Decimal, Field(ge=0, le=100000, decimal_places=2)]
    preco_mensal_brl: Annotated[Decimal | None, Field(ge=0, decimal_places=2)] = Field(
        default=None, description="Nulo = preço definido em contrato (cobrança manual)."
    )
    ativo: bool = True


class PlanoComercialIn(PlanoComercial, Entrada):
    pass


class Uso(BaseModel):
    membros: int
    convites_pendentes: int
    dossies: int
    armazenamento_mb: Decimal
    assinaturas_alerta: int
    orcamento_ia_usd: Decimal


class Assinatura(BaseModel):
    organizacao_id: uuid.UUID
    organizacao: str
    status_organizacao: str
    plano: PlanoComercial
    situacao_cobranca: str
    desde: datetime
    uso: Uso
    acima_do_limite: list[str]
    encerramento_solicitado_em: datetime | None
    encerrada_em: datetime | None
    expurgo_apos: date | None


class MudancaPlanoIn(Entrada):
    plano: Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{2,30}$")]
    motivo: Annotated[str, Field(min_length=3, max_length=500)]
    situacao_cobranca: Literal["teste", "em_dia", "pendente", "inadimplente", "isento"] | None = (
        None
    )


class StatusOrganizacaoIn(Entrada):
    status: Literal["ativa", "suspensa"]
    motivo: Annotated[str, Field(min_length=3, max_length=500)]


class FaturaIn(Entrada):
    mes_referencia: date = Field(description="Primeiro dia do mês (AAAA-MM-01).")
    valor_brl: Annotated[Decimal, Field(gt=0, le=10_000_000, decimal_places=2)]
    vencimento: date
    observacao: Annotated[str | None, Field(max_length=1000)] = None


class FaturaPatch(Entrada):
    status: Literal["paga", "cancelada"]
    referencia_pagamento: Annotated[str | None, Field(max_length=200)] = None


class Fatura(BaseModel):
    id: uuid.UUID
    organizacao_id: uuid.UUID
    mes_referencia: date
    valor_brl: Decimal
    vencimento: date
    status: str
    paga_em: datetime | None
    referencia_pagamento: str | None
    observacao: str | None
    criada_em: datetime


class Marca(BaseModel):
    nome_exibicao: str | None
    cor_primaria: str | None
    tem_logo: bool
    atualizada_em: datetime | None


class MarcaIn(Entrada):
    nome_exibicao: Annotated[str | None, Field(min_length=3, max_length=120)] = None
    cor_primaria: Annotated[str | None, Field(pattern=r"^#[0-9a-fA-F]{6}$")] = None


class SolicitacaoIn(Entrada):
    instituicao: Annotated[str, Field(min_length=3, max_length=200)]
    tipo: TipoOrganizacao
    cnpj: Annotated[str, Field(min_length=14, max_length=18)]
    municipio_ibge: Annotated[str | None, Field(pattern=r"^[0-9]{7}$")] = None
    contato_nome: Annotated[str, Field(min_length=3, max_length=120)]
    contato_email: Email
    mensagem: Annotated[str | None, Field(max_length=2000)] = None
    consentimento: bool = Field(description="Aceite do uso dos dados de contato para o retorno.")


class SolicitacaoOut(BaseModel):
    id: uuid.UUID
    instituicao: str
    tipo: str
    cnpj: str
    municipio_ibge: str | None
    contato_nome: str
    contato_email: str
    mensagem: str | None
    status: str
    decidida_em: datetime | None
    nota_decisao: str | None
    organizacao_id: uuid.UUID | None
    criada_em: datetime


class DecisaoSolicitacaoIn(Entrada):
    decisao: Literal["aprovar", "rejeitar"]
    nota: Annotated[str | None, Field(max_length=1000)] = None
    slug: Annotated[str | None, Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=80)] = None
    plano: Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{2,30}$")] = "piloto"


class EtapaImplantacao(BaseModel):
    etapa: str
    concluida: bool
    detalhe: str


class EncerramentoIn(Entrada):
    confirmacao: Annotated[str, Field(max_length=80)] = Field(
        description="Digite o identificador (slug) da organização para confirmar."
    )


class EncerramentoOut(BaseModel):
    solicitado_em: datetime | None
    encerrada_em: datetime | None
    expurgo_apos: date | None
    mensagem: str


class PublicacaoIn(Entrada):
    dossie_id: uuid.UUID
    titulo: Annotated[str, Field(min_length=3, max_length=200)]


class RevisaoPublicacaoIn(Entrada):
    nota: Annotated[str | None, Field(max_length=1000)] = None


class Publicacao(BaseModel):
    id: uuid.UUID
    dossie_id: uuid.UUID | None
    tipo: str
    titulo: str
    projecao: dict[str, Any]
    sha256: str
    status: str
    criada_em: datetime
    enviada_em: datetime | None
    revisada_em: datetime | None
    nota_revisao: str | None
    publicada_em: datetime | None
    retirada_em: datetime | None
    preparada_por_id: uuid.UUID
    preparada_por: str | None = Field(description="Nome de quem preparou (quatro olhos)")
    revisada_por: str | None


class PortalResumo(BaseModel):
    slug: str
    nome: str
    atualizado_em: datetime


class PublicacaoPublica(BaseModel):
    id: uuid.UUID
    tipo: str
    titulo: str
    projecao: dict[str, Any]
    sha256: str
    publicada_em: datetime


class PortalOrganizacao(BaseModel):
    nome: str
    tipo: str
    municipio_ibge: str | None
    cor_primaria: str | None
    tem_logo: bool
    publicacoes: list[PublicacaoPublica]
    aviso: str = (
        "Portal público: apenas resumos revisados e aprovados pela organização. Documentos "
        "privados não são publicados."
    )


# ================================================================== auxiliares


def _plano(r: Any) -> PlanoComercial:
    return PlanoComercial(
        codigo=r.code,
        nome=r.name,
        descricao=r.description,
        max_membros=r.max_members,
        max_dossies=r.max_dossiers,
        max_armazenamento_mb=r.max_storage_mb,
        max_assinaturas_alerta=r.max_alert_subscriptions,
        max_orcamento_ia_usd=r.max_ai_budget_usd,
        preco_mensal_brl=r.monthly_price_brl,
        ativo=r.active,
    )


def _uso(conn: Connection, org: uuid.UUID) -> Uso:
    u = conn.execute(text("SELECT * FROM core.uso_organizacao(:o)"), {"o": org}).first()
    if u is None:
        raise ApiError(404, "Organização não encontrada.")
    return Uso(
        membros=u.membros,
        convites_pendentes=u.convites_pendentes,
        dossies=u.dossies,
        armazenamento_mb=(Decimal(u.armazenamento_bytes) / Decimal(1048576)).quantize(
            Decimal("0.01")
        ),
        assinaturas_alerta=u.assinaturas_alerta,
        orcamento_ia_usd=Decimal(u.orcamento_ia_usd),
    )


def _acima(plano: PlanoComercial, uso: Uso) -> list[str]:
    excessos = []
    if uso.membros > plano.max_membros:
        excessos.append(f"membros: {uso.membros} de {plano.max_membros}")
    if uso.dossies > plano.max_dossies:
        excessos.append(f"dossiês: {uso.dossies} de {plano.max_dossies}")
    if uso.armazenamento_mb > plano.max_armazenamento_mb:
        excessos.append(f"armazenamento: {uso.armazenamento_mb} MB de {plano.max_armazenamento_mb}")
    if uso.assinaturas_alerta > plano.max_assinaturas_alerta:
        excessos.append(
            f"assinaturas de alerta: {uso.assinaturas_alerta} de {plano.max_assinaturas_alerta}"
        )
    if uso.orcamento_ia_usd > plano.max_orcamento_ia_usd:
        excessos.append(
            f"orçamento de IA: USD {uso.orcamento_ia_usd} de {plano.max_orcamento_ia_usd}"
        )
    return excessos


def _assinatura(conn: Connection, org: uuid.UUID) -> Assinatura:
    r = conn.execute(
        text(
            """
        SELECT o.id, o.name, o.status, o.closure_requested_at, o.closed_at, o.purge_after,
               op.billing_status, op.started_at, p.*
          FROM core.organizations o
          JOIN core.organization_plans op ON op.organization_id = o.id
          JOIN core.plans p ON p.code = op.plan_code
         WHERE o.id = :o
        """
        ),
        {"o": org},
    ).first()
    if r is None:
        raise ApiError(404, "Organização não encontrada.")
    plano = _plano(r)
    uso = _uso(conn, org)
    return Assinatura(
        organizacao_id=r.id,
        organizacao=r.name,
        status_organizacao=r.status,
        plano=plano,
        situacao_cobranca=r.billing_status,
        desde=r.started_at,
        uso=uso,
        acima_do_limite=_acima(plano, uso),
        encerramento_solicitado_em=r.closure_requested_at,
        encerrada_em=r.closed_at,
        expurgo_apos=r.purge_after,
    )


def _fatura(r: Any) -> Fatura:
    return Fatura(
        id=r.id,
        organizacao_id=r.organization_id,
        mes_referencia=r.reference_month,
        valor_brl=r.amount_brl,
        vencimento=r.due_date,
        status=r.status,
        paga_em=r.paid_at,
        referencia_pagamento=r.payment_reference,
        observacao=r.note,
        criada_em=r.created_at,
    )


def _solicitacao(r: Any) -> SolicitacaoOut:
    return SolicitacaoOut(
        id=r.id,
        instituicao=r.institution_name,
        tipo=r.institution_type,
        cnpj=r.cnpj,
        municipio_ibge=r.municipality_code,
        contato_nome=r.contact_name,
        contato_email=r.contact_email,
        mensagem=r.message,
        status=r.status,
        decidida_em=r.decided_at,
        nota_decisao=r.decision_note,
        organizacao_id=r.organization_id,
        criada_em=r.created_at,
    )


def _nomes(conn: Connection, ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    if not ids:
        return {}
    rows = conn.execute(
        text("SELECT id, display_name FROM core.users WHERE id = ANY(:i)"), {"i": list(ids)}
    ).all()
    return {r.id: r.display_name for r in rows}


def _publicacao(r: Any, nomes: dict[uuid.UUID, str]) -> Publicacao:
    return Publicacao(
        id=r.id,
        dossie_id=r.dossier_id,
        tipo=r.kind,
        titulo=r.title,
        projecao=r.projection,
        sha256=bytes(r.content_sha256).hex(),
        status=r.status,
        criada_em=r.created_at,
        enviada_em=r.submitted_at,
        revisada_em=r.reviewed_at,
        nota_revisao=r.review_note,
        publicada_em=r.published_at,
        retirada_em=r.withdrawn_at,
        preparada_por_id=r.created_by,
        preparada_por=nomes.get(r.created_by),
        revisada_por=nomes.get(r.reviewed_by) if r.reviewed_by else None,
    )


def _publicacoes(conn: Connection, rows: list[Any]) -> list[Publicacao]:
    ids = {r.created_by for r in rows} | {r.reviewed_by for r in rows if r.reviewed_by}
    nomes = _nomes(conn, ids)
    return [_publicacao(r, nomes) for r in rows]


def _projecao_dossie(conn: Connection, dossie_id: uuid.UUID, titulo: str) -> dict[str, Any]:
    """Lista BRANCA de campos publicáveis. Nada de documentos, arquivos, hashes, lançamentos,
    conciliações, justificativas internas ou nomes de pessoas."""
    rel = relatorio_dossie(conn, dossie_id)
    emenda = None
    if rel.dossie.emenda_id is not None:
        e = conn.execute(
            text("SELECT code, year FROM public_data.amendments WHERE id = :i"),
            {"i": rel.dossie.emenda_id},
        ).first()
        if e is not None:
            emenda = {"codigo": e.code, "ano": e.year}
    pago = rel.valores.pagamento_federal
    return {
        "titulo": titulo,
        "exercicio": rel.dossie.ano,
        "emenda": emenda,
        "plano_de_trabalho": {"status": rel.plano_status},
        "elegibilidade": [{"despesa": m.despesa, "situacao": m.status} for m in rel.matriz],
        "pagamento_federal_brl": str(pago) if pago is not None else None,
        "ressalvas": rel.ressalvas,
        "fontes": ["CGU — API do Portal da Transparência (dados de emendas e pagamentos)"]
        if emenda
        else [],
        "observacao": "Resumo publicado pela organização; pagamento federal não equivale a "
        "saldo municipal. Documentos do processo não são publicados.",
    }


def _hash(dados: dict[str, Any]) -> bytes:
    return hashlib.sha256(
        json.dumps(dados, sort_keys=True, ensure_ascii=False).encode("utf-8")
    ).digest()


# ================================================================== plataforma


@admin_router.get("/planos", response_model=list[PlanoComercial], summary="Planos")
def listar_planos(request: Request, info: AdminSessao) -> list[PlanoComercial]:
    with session_tx(request, info, platform_admin=True) as conn:
        rows = conn.execute(text("SELECT * FROM core.plans ORDER BY code")).all()
    return [_plano(r) for r in rows]


@admin_router.put(
    "/planos/{codigo}", response_model=PlanoComercial, summary="Criar ou alterar plano"
)
def salvar_plano(
    codigo: str, body: PlanoComercialIn, request: Request, info: AdminSessao
) -> PlanoComercial:
    if body.codigo != codigo:
        raise ApiError(422, "O código no corpo deve ser igual ao da rota.")
    with session_tx(request, info, platform_admin=True) as conn:
        r = conn.execute(
            text(
                """
            INSERT INTO core.plans (code, name, description, max_members, max_dossiers,
                max_storage_mb, max_alert_subscriptions, max_ai_budget_usd, monthly_price_brl,
                active)
            VALUES (:c, :n, :d, :mm, :md, :ms, :ma, :mi, :pr, :at)
            ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name,
                description = EXCLUDED.description, max_members = EXCLUDED.max_members,
                max_dossiers = EXCLUDED.max_dossiers, max_storage_mb = EXCLUDED.max_storage_mb,
                max_alert_subscriptions = EXCLUDED.max_alert_subscriptions,
                max_ai_budget_usd = EXCLUDED.max_ai_budget_usd,
                monthly_price_brl = EXCLUDED.monthly_price_brl, active = EXCLUDED.active,
                updated_at = now()
            RETURNING *
            """
            ),
            {
                "c": codigo,
                "n": body.nome.strip(),
                "d": body.descricao,
                "mm": body.max_membros,
                "md": body.max_dossies,
                "ms": body.max_armazenamento_mb,
                "ma": body.max_assinaturas_alerta,
                "mi": body.max_orcamento_ia_usd,
                "pr": body.preco_mensal_brl,
                "at": body.ativo,
            },
        ).one()
        audit.record(
            conn,
            "admin.plano_salvo",
            actor=info.user_id,
            object_type="plano",
            request_id=_rid(request),
            metadata={"codigo": codigo},
        )
    return _plano(r)


@admin_router.get(
    "/organizacoes/{organizacao_id}/assinatura",
    response_model=Assinatura,
    summary="PlanoComercial, cobrança e uso de uma organização",
)
def assinatura_admin(organizacao_id: uuid.UUID, request: Request, info: AdminSessao) -> Assinatura:
    with session_tx(request, info, platform_admin=True) as conn:
        return _assinatura(conn, organizacao_id)


@admin_router.put(
    "/organizacoes/{organizacao_id}/plano",
    response_model=Assinatura,
    summary="Mudar plano (registra histórico e uso acima do limite)",
)
def mudar_plano(
    organizacao_id: uuid.UUID, body: MudancaPlanoIn, request: Request, info: AdminSessao
) -> Assinatura:
    with session_tx(request, info, platform_admin=True) as conn:
        atual = _assinatura(conn, organizacao_id)
        novo = conn.execute(
            text("SELECT * FROM core.plans WHERE code = :c AND active"), {"c": body.plano}
        ).first()
        if novo is None:
            raise ApiError(422, "PlanoComercial inexistente ou inativo.", code="plano_invalido")
        excessos = _acima(_plano(novo), atual.uso)
        conn.execute(
            text(
                """
            UPDATE core.organization_plans SET plan_code = :p,
                billing_status = coalesce(CAST(:b AS text), billing_status), updated_at = now()
             WHERE organization_id = :o
            """
            ),
            {"p": body.plano, "b": body.situacao_cobranca, "o": organizacao_id},
        )
        conn.execute(
            text(
                """
            INSERT INTO core.plan_changes (id, organization_id, from_plan, to_plan, changed_by,
                reason, over_limit)
            VALUES (:id, :o, :de, :para, core.current_user_id(), :m, CAST(:x AS jsonb))
            """
            ),
            {
                "id": new_id(),
                "o": organizacao_id,
                "de": atual.plano.codigo,
                "para": body.plano,
                "m": body.motivo.strip(),
                "x": json.dumps({"acima_do_limite": excessos}, ensure_ascii=False),
            },
        )
        audit.record(
            conn,
            "admin.plano_alterado",
            actor=info.user_id,
            organization=organizacao_id,
            object_type="organizacao",
            object_id=organizacao_id,
            request_id=_rid(request),
            metadata={"de": atual.plano.codigo, "para": body.plano, "excessos": len(excessos)},
        )
        return _assinatura(conn, organizacao_id)


@admin_router.put(
    "/organizacoes/{organizacao_id}/status",
    response_model=Assinatura,
    summary="Suspender ou reativar organização",
)
def status_organizacao(
    organizacao_id: uuid.UUID, body: StatusOrganizacaoIn, request: Request, info: AdminSessao
) -> Assinatura:
    with session_tx(request, info, platform_admin=True) as conn:
        n = conn.execute(
            text(
                "UPDATE core.organizations SET status = :s, updated_at = now() "
                "WHERE id = :o AND status <> 'encerrada'"
            ),
            {"s": body.status, "o": organizacao_id},
        ).rowcount
        if n == 0:
            raise ApiError(409, "Organização inexistente ou encerrada.")
        audit.record(
            conn,
            "admin.organizacao_status",
            actor=info.user_id,
            organization=organizacao_id,
            object_type="organizacao",
            object_id=organizacao_id,
            request_id=_rid(request),
            metadata={"status": body.status, "motivo": body.motivo[:200]},
        )
        return _assinatura(conn, organizacao_id)


@admin_router.post(
    "/organizacoes/{organizacao_id}/faturas",
    response_model=Fatura,
    status_code=status.HTTP_201_CREATED,
    summary="Lançar fatura manual",
)
def lancar_fatura(
    organizacao_id: uuid.UUID, body: FaturaIn, request: Request, info: AdminSessao
) -> Fatura:
    if body.mes_referencia.day != 1:
        raise ApiError(422, "O mês de referência deve ser o dia 1 (AAAA-MM-01).")
    try:
        with session_tx(request, info, platform_admin=True) as conn:
            r = conn.execute(
                text(
                    """
                INSERT INTO core.invoices (id, organization_id, reference_month, amount_brl,
                    due_date, note, created_by)
                VALUES (:id, :o, :m, :v, :ven, :obs, core.current_user_id()) RETURNING *
                """
                ),
                {
                    "id": new_id(),
                    "o": organizacao_id,
                    "m": body.mes_referencia,
                    "v": body.valor_brl,
                    "ven": body.vencimento,
                    "obs": body.observacao,
                },
            ).one()
            audit.record(
                conn,
                "admin.fatura_lancada",
                actor=info.user_id,
                organization=organizacao_id,
                object_type="fatura",
                object_id=r.id,
                request_id=_rid(request),
                metadata={"mes": body.mes_referencia.isoformat(), "valor": str(body.valor_brl)},
            )
    except DBAPIError as exc:
        if isinstance(exc.orig, psycopg.errors.UniqueViolation):
            raise ApiError(409, "Já existe fatura ativa para este mês.") from exc
        if isinstance(exc.orig, psycopg.errors.ForeignKeyViolation):
            raise ApiError(404, "Organização não encontrada.") from exc
        raise
    return _fatura(r)


@admin_router.get(
    "/organizacoes/{organizacao_id}/faturas",
    response_model=list[Fatura],
    summary="Faturas de uma organização",
)
def faturas_da_organizacao(
    organizacao_id: uuid.UUID, request: Request, info: AdminSessao
) -> list[Fatura]:
    with session_tx(request, info, platform_admin=True) as conn:
        rows = conn.execute(
            text(
                "SELECT * FROM core.invoices WHERE organization_id = :o "
                "ORDER BY reference_month DESC LIMIT 120"
            ),
            {"o": organizacao_id},
        ).all()
    return [_fatura(r) for r in rows]


@admin_router.patch("/faturas/{fatura_id}", response_model=Fatura, summary="Baixar/cancelar")
def atualizar_fatura(
    fatura_id: uuid.UUID, body: FaturaPatch, request: Request, info: AdminSessao
) -> Fatura:
    with session_tx(request, info, platform_admin=True) as conn:
        r = conn.execute(
            text(
                """
            UPDATE core.invoices SET status = :s,
                paid_at = CASE WHEN :s = 'paga' THEN now() END,
                payment_reference = :ref, updated_at = now()
             WHERE id = :i AND status = 'aberta' RETURNING *
            """
            ),
            {"s": body.status, "ref": body.referencia_pagamento, "i": fatura_id},
        ).first()
        if r is None:
            raise ApiError(409, "Fatura inexistente ou já baixada/cancelada.")
        audit.record(
            conn,
            "admin.fatura_atualizada",
            actor=info.user_id,
            organization=r.organization_id,
            object_type="fatura",
            object_id=fatura_id,
            request_id=_rid(request),
            metadata={"status": body.status},
        )
    return _fatura(r)


@admin_router.get(
    "/solicitacoes", response_model=list[SolicitacaoOut], summary="Solicitações de acesso"
)
def listar_solicitacoes(request: Request, info: AdminSessao) -> list[SolicitacaoOut]:
    with session_tx(request, info, platform_admin=True) as conn:
        rows = conn.execute(
            text("SELECT * FROM core.onboarding_requests ORDER BY created_at DESC LIMIT 200")
        ).all()
    return [_solicitacao(r) for r in rows]


@admin_router.post(
    "/solicitacoes/{solicitacao_id}/decisao",
    response_model=SolicitacaoOut,
    summary="Aprovar (cria organização + convite do admin) ou rejeitar",
)
def decidir_solicitacao(
    solicitacao_id: uuid.UUID,
    body: DecisaoSolicitacaoIn,
    request: Request,
    info: AdminSessao,
    tarefas: BackgroundTasks,
) -> SolicitacaoOut:
    with session_tx(request, info, platform_admin=True) as conn:
        s = conn.execute(
            text(
                "SELECT * FROM core.onboarding_requests WHERE id = :i AND status = 'pendente' "
                "FOR UPDATE"
            ),
            {"i": solicitacao_id},
        ).first()
        if s is None:
            raise ApiError(409, "Solicitação inexistente ou já decidida.")
        org_id = None
        if body.decisao == "aprovar":
            if not body.slug:
                raise ApiError(422, "Informe o identificador (slug) da nova organização.")
            org_id = new_id()
            try:
                with conn.begin_nested():
                    conn.execute(
                        text(
                            """
                        INSERT INTO core.organizations (id, name, type, slug, cnpj,
                            municipality_code_ibge) VALUES (:id, :n, :t, :s, :c, :m)
                        """
                        ),
                        {
                            "id": org_id,
                            "n": s.institution_name,
                            "t": s.institution_type,
                            "s": body.slug,
                            "c": s.cnpj,
                            "m": s.municipality_code,
                        },
                    )
            except DBAPIError as exc:
                if isinstance(exc.orig, psycopg.errors.UniqueViolation):
                    raise ApiError(409, "Já existe organização com este slug.") from exc
                raise
            conn.execute(
                text(
                    "UPDATE core.organization_plans SET plan_code = :p WHERE organization_id = :o"
                ),
                {"p": body.plano, "o": org_id},
            )
            criar_convite(
                conn,
                request,
                tarefas,
                org_id=org_id,
                inviter=info.user_id,
                email=s.contact_email,
                papel="admin_org",
            )
        r = conn.execute(
            text(
                """
            UPDATE core.onboarding_requests SET status = :st, decided_by = core.current_user_id(),
                decided_at = now(), decision_note = :n, organization_id = :o
             WHERE id = :i RETURNING *
            """
            ),
            {
                "st": "aprovada" if body.decisao == "aprovar" else "rejeitada",
                "n": body.nota,
                "o": org_id,
                "i": solicitacao_id,
            },
        ).one()
        audit.record(
            conn,
            "admin.onboarding_decidido",
            actor=info.user_id,
            organization=org_id,
            object_type="solicitacao",
            object_id=solicitacao_id,
            request_id=_rid(request),
            metadata={"decisao": body.decisao},
        )
    return _solicitacao(r)


@admin_router.post(
    "/organizacoes/{organizacao_id}/encerramento",
    response_model=EncerramentoOut,
    summary="Executar encerramento solicitado (bloqueia acesso; não apaga dados)",
)
def encerrar(organizacao_id: uuid.UUID, request: Request, info: AdminSessao) -> EncerramentoOut:
    with session_tx(request, info, platform_admin=True) as conn:
        expurgo = conn.execute(
            text("SELECT core.admin_encerrar_organizacao(:o, :d)"),
            {"o": organizacao_id, "d": DIAS_MINIMOS_ENCERRAMENTO},
        ).scalar()
        if expurgo is None:
            raise ApiError(409, "Encerramento não solicitado pela organização ou já executado.")
        audit.record(
            conn,
            "admin.organizacao_encerrada",
            actor=info.user_id,
            organization=organizacao_id,
            object_type="organizacao",
            object_id=organizacao_id,
            request_id=_rid(request),
            metadata={"expurgo_apos": expurgo.isoformat()},
        )
        a = _assinatura(conn, organizacao_id)
    return EncerramentoOut(
        solicitado_em=a.encerramento_solicitado_em,
        encerrada_em=a.encerrada_em,
        expurgo_apos=a.expurgo_apos,
        mensagem="Organização encerrada: acesso bloqueado. Dados mantidos até a data de expurgo "
        "(maior retenção dos documentos ou prazo mínimo).",
    )


# ================================================================== organização


@org_router.get("/assinatura", response_model=Assinatura, summary="PlanoComercial, limites e uso")
def minha_assinatura(request: Request, info: OrgSessao) -> Assinatura:
    if info.organization_id is None:
        raise ApiError(403, "Selecione uma organização.")
    with session_tx(request, info) as conn:
        return _assinatura(conn, info.organization_id)


@org_router.get("/faturas", response_model=list[Fatura], summary="Faturas (admin da organização)")
def minhas_faturas(request: Request, info: OrgSessao) -> list[Fatura]:
    with session_tx(request, info) as conn:
        require_permission(conn, "organizacao.administrar")
        rows = conn.execute(
            text("SELECT * FROM core.invoices ORDER BY reference_month DESC LIMIT 60")
        ).all()
    return [_fatura(r) for r in rows]


@org_router.get("/marca", response_model=Marca, summary="Marca da organização")
def obter_marca(request: Request, info: OrgSessao) -> Marca:
    with session_tx(request, info) as conn:
        r = conn.execute(
            text(
                "SELECT * FROM core.organization_branding "
                "WHERE organization_id = core.current_org_id()"
            )
        ).first()
    return Marca(
        nome_exibicao=r.display_name if r else None,
        cor_primaria=r.primary_color if r else None,
        tem_logo=bool(r and r.logo_storage_key),
        atualizada_em=r.updated_at if r else None,
    )


@org_router.put("/marca", response_model=Marca, summary="Alterar nome de exibição e cor")
def salvar_marca(body: MarcaIn, request: Request, info: OrgSessao) -> Marca:
    with session_tx(request, info) as conn:
        require_permission(conn, "organizacao.administrar")
        conn.execute(
            text(
                """
            INSERT INTO core.organization_branding (organization_id, display_name, primary_color,
                updated_by, updated_at)
            VALUES (core.current_org_id(), :n, :c, core.current_user_id(), now())
            ON CONFLICT (organization_id) DO UPDATE SET display_name = EXCLUDED.display_name,
                primary_color = EXCLUDED.primary_color, updated_by = EXCLUDED.updated_by,
                updated_at = now()
            """
            ),
            {"n": body.nome_exibicao, "c": body.cor_primaria},
        )
        audit.record(
            conn,
            "organizacao.marca_alterada",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="organizacao",
            object_id=info.organization_id,
            request_id=_rid(request),
        )
    return obter_marca(request, info)


@org_router.get(
    "/marca/logo",
    response_class=Response,
    summary="Logo da organização (membros; não depende do portal público)",
    responses={200: {"content": {"image/png": {}, "image/jpeg": {}}}},
)
def logo_da_organizacao(request: Request, info: OrgSessao) -> Response:
    if info.organization_id is None:
        raise ApiError(403, "Selecione uma organização.")
    with session_tx(request, info) as conn:
        r = conn.execute(
            text(
                "SELECT logo_storage_key, logo_mime, logo_sha256 FROM core.organization_branding "
                "WHERE organization_id = core.current_org_id()"
            )
        ).first()
    if r is None or r.logo_storage_key is None:
        raise ApiError(404, "A organização não tem logo.")
    data = _storage(request).read(info.organization_id, r.logo_storage_key)
    if hashlib.sha256(data).digest() != bytes(r.logo_sha256):
        raise ApiError(500, "Integridade da logo não confirmada.")
    return Response(
        data,
        media_type=r.logo_mime,
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300"},
    )


@org_router.put(
    "/marca/logo",
    response_model=Marca,
    summary="Enviar logo (PNG ou JPEG, até 256 KB; corpo binário)",
    openapi_extra={
        "requestBody": {
            "content": {
                "application/octet-stream": {"schema": {"type": "string", "format": "binary"}}
            },
            "required": True,
        }
    },
)
async def enviar_logo(request: Request, info: OrgSessao) -> Marca:
    if info.organization_id is None:
        raise ApiError(403, "Selecione uma organização.")
    data = b""
    async for parte in request.stream():
        data += parte
        if len(data) > LOGO_MAX:
            raise ApiError(413, "Logo acima de 256 KB.")
    try:
        mime = uploads.sniff(data, "logo.png" if data.startswith(b"\x89PNG") else "logo.jpg")
    except uploads.UploadRecusado as exc:
        raise ApiError(415, "Envie a logo em PNG ou JPEG.", code="arquivo_recusado") from exc
    if mime not in (uploads.PNG, uploads.JPEG):
        raise ApiError(415, "Envie a logo em PNG ou JPEG.", code="arquivo_recusado")
    verificar_antivirus(request, data, "logo")
    with session_tx(request, info) as conn:
        require_permission(conn, "organizacao.administrar")
        chave = _storage(request).save(info.organization_id, data)
        conn.execute(
            text(
                """
            INSERT INTO core.organization_branding (organization_id, logo_storage_key, logo_mime,
                logo_sha256, updated_by, updated_at)
            VALUES (core.current_org_id(), :k, :m, :h, core.current_user_id(), now())
            ON CONFLICT (organization_id) DO UPDATE
                SET logo_storage_key = EXCLUDED.logo_storage_key,
                logo_mime = EXCLUDED.logo_mime, logo_sha256 = EXCLUDED.logo_sha256,
                updated_by = EXCLUDED.updated_by, updated_at = now()
            """
            ),
            {"k": chave, "m": mime, "h": hashlib.sha256(data).digest()},
        )
    return obter_marca(request, info)


@org_router.get(
    "/implantacao", response_model=list[EtapaImplantacao], summary="Checklist de implantação"
)
def implantacao(request: Request, info: OrgSessao) -> list[EtapaImplantacao]:
    with session_tx(request, info) as conn:
        r = conn.execute(
            text(
                """
            SELECT o.municipality_code_ibge IS NOT NULL AS municipio,
                   EXISTS (SELECT 1 FROM core.organization_municipalities m
                            WHERE m.organization_id = o.id) AS cobertura,
                   (SELECT count(*) FROM core.memberships m WHERE m.organization_id = o.id
                       AND m.status = 'ativo') AS membros,
                   EXISTS (SELECT 1 FROM core.organization_branding b
                            WHERE b.organization_id = o.id) AS marca,
                   EXISTS (SELECT 1 FROM workspace.dossiers d
                            WHERE d.organization_id = o.id) AS dossie,
                   EXISTS (SELECT 1 FROM workspace.ai_settings a
                            WHERE a.organization_id = o.id AND a.enabled) AS ia,
                   EXISTS (SELECT 1 FROM workspace.alert_subscriptions s
                            WHERE s.organization_id = o.id) AS alerta
              FROM core.organizations o WHERE o.id = core.current_org_id()
            """
            )
        ).one()
    return [
        EtapaImplantacao(
            etapa="Município de referência",
            concluida=r.municipio,
            detalhe="Define o território padrão de dados e alertas.",
        ),
        EtapaImplantacao(
            etapa="Cobertura territorial",
            concluida=r.cobertura,
            detalhe="Municípios adicionais acompanhados pela organização.",
        ),
        EtapaImplantacao(
            etapa="Equipe convidada",
            concluida=r.membros > 1,
            detalhe=f"{r.membros} membro(s) ativo(s).",
        ),
        EtapaImplantacao(
            etapa="Marca",
            concluida=r.marca,
            detalhe="Nome de exibição, cor e logo usados no portal público.",
        ),
        EtapaImplantacao(
            etapa="Primeiro dossiê",
            concluida=r.dossie,
            detalhe="Processo documental de uma emenda ou convênio.",
        ),
        EtapaImplantacao(
            etapa="Política de IA",
            concluida=r.ia,
            detalhe="Aceite da política e orçamento (opcional).",
        ),
        EtapaImplantacao(
            etapa="Alertas",
            concluida=r.alerta,
            detalhe="Ao menos uma assinatura de alerta (opcional).",
        ),
    ]


@org_router.post(
    "/encerramento", response_model=EncerramentoOut, summary="Solicitar encerramento da conta"
)
def solicitar_encerramento(
    body: EncerramentoIn, request: Request, info: OrgSessao
) -> EncerramentoOut:
    with session_tx(request, info) as conn:
        require_permission(conn, "organizacao.administrar")
        slug = conn.execute(
            text("SELECT slug FROM core.organizations WHERE id = core.current_org_id()")
        ).scalar()
        if body.confirmacao != slug:
            raise ApiError(422, "Confirmação incorreta: digite o identificador da organização.")
        conn.execute(text("SELECT core.solicitar_encerramento()"))
        audit.record(
            conn,
            "organizacao.encerramento_solicitado",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="organizacao",
            object_id=info.organization_id,
            request_id=_rid(request),
        )
        r = conn.execute(
            text(
                "SELECT closure_requested_at, closed_at, purge_after FROM core.organizations "
                "WHERE id = core.current_org_id()"
            )
        ).one()
    return EncerramentoOut(
        solicitado_em=r.closure_requested_at,
        encerrada_em=r.closed_at,
        expurgo_apos=r.purge_after,
        mensagem="Encerramento solicitado. A administração da plataforma confirmará; exporte os "
        "dados antes. Nada é apagado antes do fim da retenção dos documentos.",
    )


_TABELAS_EXPORTACAO = {
    "dossies": "SELECT * FROM workspace.dossiers",
    "documentos": "SELECT * FROM workspace.documents",
    "versoes_documentos": "SELECT id, document_id, version, original_name, mime_type, "
    "size_bytes, encode(sha256, 'hex') AS sha256, uploaded_at, storage_key "
    "FROM workspace.document_versions",
    "planos_trabalho": "SELECT * FROM workspace.plans",
    "metas": "SELECT * FROM workspace.plan_goals",
    "elementos_despesa": "SELECT * FROM workspace.plan_expense_items",
    "elegibilidade": "SELECT * FROM workspace.eligibility_reviews",
    "lancamentos": "SELECT * FROM workspace.execution_entries",
    "conciliacoes": "SELECT * FROM workspace.reconciliations",
    "buscas_salvas": "SELECT * FROM workspace.saved_searches",
    "publicacoes": "SELECT id, dossier_id, kind, title, projection, status, created_at, "
    "published_at, withdrawn_at FROM workspace.publications",
    "perguntas_ia": "SELECT id, question, mode, provider, model, response, cost_usd, "
    "review_status, review_note, created_at FROM workspace.ai_requests",
    "membros": "SELECT u.email_normalized AS email, u.display_name AS nome, m.role AS papel, "
    "m.status, m.created_at FROM core.memberships m JOIN core.users u ON u.id = m.user_id "
    "WHERE m.organization_id = core.current_org_id()",
}


def _json(valor: Any) -> Any:
    if isinstance(valor, (datetime, date)):
        return valor.isoformat()
    if isinstance(valor, (uuid.UUID, Decimal)):
        return str(valor)
    if isinstance(valor, (bytes, memoryview)):
        return bytes(valor).hex()
    return valor


class _ExportacaoGrande(Exception):
    pass


def _gravar_exportacao(
    conn: Connection,
    storage: StorageProvider,
    organizacao_id: uuid.UUID,
    destino: BinaryIO,
    limite_bytes: int | None,
) -> tuple[dict[str, Any], int]:
    """ZIP com os dados (JSON) e os arquivos da organização do contexto (RLS) + manifesto com
    SHA-256 de cada item. Versões já expurgadas (retenção vencida) não têm mais arquivo."""
    manifesto: dict[str, Any] = {
        "organizacao_id": str(organizacao_id),
        "gerado_em": datetime.now(UTC).isoformat(),
        "arquivos": {},
    }
    total = 0
    with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as z:
        for nome, sql in _TABELAS_EXPORTACAO.items():
            linhas = [{k: _json(v) for k, v in r._mapping.items()} for r in conn.execute(text(sql))]
            conteudo = json.dumps(linhas, ensure_ascii=False, indent=1).encode("utf-8")
            z.writestr(f"dados/{nome}.json", conteudo)
            manifesto["arquivos"][f"dados/{nome}.json"] = hashlib.sha256(conteudo).hexdigest()
        for v in conn.execute(
            text(
                "SELECT document_id, version, original_name, storage_key "
                "FROM workspace.document_versions WHERE purged_at IS NULL ORDER BY uploaded_at"
            )
        ):
            data = storage.read(organizacao_id, v.storage_key)
            total += len(data)
            if limite_bytes is not None and total > limite_bytes:
                raise _ExportacaoGrande
            caminho = f"arquivos/{v.document_id}/v{v.version}-{v.original_name}"
            z.writestr(caminho, data)
            manifesto["arquivos"][caminho] = hashlib.sha256(data).hexdigest()
        z.writestr(
            "manifesto.json", json.dumps(manifesto, ensure_ascii=False, indent=1).encode("utf-8")
        )
    return manifesto, total


@org_router.get(
    "/exportacao",
    response_class=Response,
    summary="Exportar os dados da organização (ZIP com JSON e arquivos; até 200 MB)",
    responses={200: {"content": {"application/zip": {}}}},
)
def exportar(request: Request, info: OrgSessao) -> Response:
    if info.organization_id is None:
        raise ApiError(403, "Selecione uma organização.")
    buffer = io.BytesIO()
    with session_tx(request, info) as conn:
        require_permission(conn, "organizacao.administrar")
        try:
            manifesto, total = _gravar_exportacao(
                conn, _storage(request), info.organization_id, buffer, EXPORTACAO_MAX
            )
        except _ExportacaoGrande as exc:
            raise ApiError(
                413,
                "Exportação acima de 200 MB: use a exportação em segundo plano "
                "(POST /organizacao/exportacoes).",
                code="exportacao_grande",
            ) from exc
        audit.record(
            conn,
            "organizacao.exportacao",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="organizacao",
            object_id=info.organization_id,
            request_id=_rid(request),
            metadata={"arquivos": len(manifesto["arquivos"]), "bytes": total},
        )
    nome = f"virtusgov-exportacao-{datetime.now(UTC):%Y%m%d}.zip"
    return Response(
        buffer.getvalue(),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{nome}"',
            "Cache-Control": "no-store",
        },
    )


EXPORTACAO_VALIDADE_DIAS = 7


class Exportacao(BaseModel):
    id: uuid.UUID
    status: Literal["pendente", "processando", "pronta", "falha", "expirada"]
    solicitada_em: datetime
    concluida_em: datetime | None
    expira_em: datetime | None
    tamanho_bytes: int | None
    sha256: str | None
    erro: str | None


def _exportacao(r: Any) -> Exportacao:
    return Exportacao(
        id=r.id,
        status=r.status,
        solicitada_em=r.created_at,
        concluida_em=r.finished_at,
        expira_em=r.expires_at,
        tamanho_bytes=r.size_bytes,
        sha256=bytes(r.sha256).hex() if r.sha256 else None,
        erro=r.error,
    )


def _gerar_exportacao(
    engine: Engine,
    storage: StorageProvider,
    exportacao_id: uuid.UUID,
    usuario: uuid.UUID,
    organizacao: uuid.UUID,
    request_id: str | None,
) -> None:
    """Executada depois da resposta (BackgroundTasks), sempre com o contexto RLS de quem pediu.
    Se a API reiniciar no meio, a manutenção diária marca a exportação como falha."""
    try:
        with engine.begin() as conn:
            set_context(conn, user=usuario, organization=organizacao)
            iniciou = conn.execute(
                text(
                    "UPDATE workspace.exports SET status = 'processando', started_at = now() "
                    "WHERE id = :i AND status = 'pendente' RETURNING id"
                ),
                {"i": exportacao_id},
            ).first()
        if iniciou is None:
            return
        with storage.new_file(organizacao) as (chave, destino), engine.begin() as conn:
            set_context(conn, user=usuario, organization=organizacao)
            manifesto, total = _gravar_exportacao(conn, storage, organizacao, destino, None)
        resumo = hashlib.sha256()
        with storage.path(organizacao, chave).open("rb") as fh:
            for bloco in iter(lambda: fh.read(1024 * 1024), b""):
                resumo.update(bloco)
        with engine.begin() as conn:
            set_context(conn, user=usuario, organization=organizacao)
            conn.execute(
                text(
                    "UPDATE workspace.exports SET status = 'pronta', storage_key = :k, "
                    "size_bytes = :t, sha256 = :h, finished_at = now(), "
                    "expires_at = now() + make_interval(days => :d) WHERE id = :i"
                ),
                {
                    "k": chave,
                    "t": storage.path(organizacao, chave).stat().st_size,
                    "h": resumo.digest(),
                    "d": EXPORTACAO_VALIDADE_DIAS,
                    "i": exportacao_id,
                },
            )
            audit.record(
                conn,
                "organizacao.exportacao_gerada",
                actor=usuario,
                organization=organizacao,
                object_type="exportacao",
                object_id=exportacao_id,
                request_id=request_id,
                metadata={"arquivos": len(manifesto["arquivos"]), "bytes": total},
            )
    except Exception as exc:  # noqa: BLE001 — registra a falha para quem pediu; nada vaza
        log.error("exportacao_falhou", exportacao=str(exportacao_id), erro=type(exc).__name__)
        with engine.begin() as conn:
            set_context(conn, user=usuario, organization=organizacao)
            conn.execute(
                text(
                    "UPDATE workspace.exports SET status = 'falha', finished_at = now(), "
                    "error = 'Falha ao gerar a exportação; tente novamente.' WHERE id = :i"
                ),
                {"i": exportacao_id},
            )


@org_router.post(
    "/exportacoes",
    response_model=Exportacao,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Exportação completa em segundo plano (sem limite de 200 MB; válida por 7 dias)",
)
def solicitar_exportacao(request: Request, info: OrgSessao, tarefas: BackgroundTasks) -> Exportacao:
    if info.organization_id is None:
        raise ApiError(403, "Selecione uma organização.")
    enforce_rate_limit(
        request, "exportacao.org", str(info.organization_id), limit=3, window_seconds=86400
    )
    with session_tx(request, info) as conn:
        require_permission(conn, "organizacao.administrar")
        andamento = conn.execute(
            text(
                "SELECT 1 FROM workspace.exports WHERE status IN ('pendente', 'processando') "
                "LIMIT 1"
            )
        ).first()
        if andamento is not None:
            raise ApiError(
                409, "Já há uma exportação em andamento.", code="exportacao_em_andamento"
            )
        r = conn.execute(
            text(
                "INSERT INTO workspace.exports (id, organization_id, requested_by) "
                "VALUES (:i, core.current_org_id(), core.current_user_id()) RETURNING *"
            ),
            {"i": new_id()},
        ).one()
        audit.record(
            conn,
            "organizacao.exportacao_solicitada",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="exportacao",
            object_id=r.id,
            request_id=_rid(request),
        )
    tarefas.add_task(
        _gerar_exportacao,
        engine_of(request),
        _storage(request),
        r.id,
        info.user_id,
        info.organization_id,
        _rid(request),
    )
    return _exportacao(r)


@org_router.get("/exportacoes", response_model=list[Exportacao], summary="Exportações recentes")
def listar_exportacoes(request: Request, info: OrgSessao) -> list[Exportacao]:
    with session_tx(request, info) as conn:
        require_permission(conn, "organizacao.administrar")
        rows = conn.execute(
            text("SELECT * FROM workspace.exports ORDER BY created_at DESC LIMIT 20")
        ).all()
    return [_exportacao(r) for r in rows]


@org_router.get(
    "/exportacoes/{exportacao_id}/arquivo",
    response_class=FileResponse,
    summary="Baixar a exportação pronta",
    responses={200: {"content": {"application/zip": {}}}},
)
def baixar_exportacao(exportacao_id: uuid.UUID, request: Request, info: OrgSessao) -> Response:
    if info.organization_id is None:
        raise ApiError(403, "Selecione uma organização.")
    with session_tx(request, info) as conn:
        require_permission(conn, "organizacao.administrar")
        r = conn.execute(
            text(
                "SELECT * FROM workspace.exports WHERE id = :i AND status = 'pronta' "
                "AND expires_at > now()"
            ),
            {"i": exportacao_id},
        ).first()
        if r is None:
            raise ApiError(404, "Exportação inexistente, ainda não pronta ou expirada.")
        audit.record(
            conn,
            "organizacao.exportacao_baixada",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="exportacao",
            object_id=exportacao_id,
            request_id=_rid(request),
        )
    return FileResponse(
        _storage(request).path(info.organization_id, r.storage_key),
        media_type="application/zip",
        filename=f"virtusgov-exportacao-{r.created_at:%Y%m%d}.zip",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


# ================================================================== publicações


@pub_router.get("", response_model=list[Publicacao], summary="Publicações da organização")
def listar_publicacoes(request: Request, info: OrgSessao) -> list[Publicacao]:
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text("SELECT * FROM workspace.publications ORDER BY created_at DESC LIMIT 200")
        ).all()
        return _publicacoes(conn, list(rows))


@pub_router.post(
    "",
    response_model=Publicacao,
    status_code=status.HTTP_201_CREATED,
    summary="Criar rascunho a partir de um dossiê (projeção explícita)",
)
def criar_publicacao(body: PublicacaoIn, request: Request, info: OrgSessao) -> Publicacao:
    with session_tx(request, info) as conn:
        require_permission(conn, "portal.publicar")
        existe = conn.execute(
            text("SELECT 1 FROM workspace.dossiers WHERE id = :d"), {"d": body.dossie_id}
        ).first()
        if existe is None:
            raise ApiError(404, "Dossiê não encontrado.")
        projecao = _projecao_dossie(conn, body.dossie_id, body.titulo.strip())
        r = conn.execute(
            text(
                """
            INSERT INTO workspace.publications (id, organization_id, dossier_id, kind, title,
                projection, content_sha256, created_by)
            VALUES (:id, core.current_org_id(), :d, 'dossie_resumo', :t, CAST(:p AS jsonb), :h,
                    core.current_user_id())
            RETURNING *
            """
            ),
            {
                "id": new_id(),
                "d": body.dossie_id,
                "t": body.titulo.strip(),
                "p": json.dumps(projecao, ensure_ascii=False),
                "h": _hash(projecao),
            },
        ).one()
        return _publicacoes(conn, [r])[0]


@pub_router.post("/{publicacao_id}/enviar", response_model=Publicacao, summary="Enviar à revisão")
def enviar_revisao(publicacao_id: uuid.UUID, request: Request, info: OrgSessao) -> Publicacao:
    with session_tx(request, info) as conn:
        require_permission(conn, "portal.publicar")
        r = conn.execute(
            text(
                "UPDATE workspace.publications SET status = 'em_revisao', submitted_at = now() "
                "WHERE id = :i AND status = 'rascunho' RETURNING *"
            ),
            {"i": publicacao_id},
        ).first()
        if r is None:
            raise ApiError(409, "Publicação inexistente ou fora do estado de rascunho.")
        return _publicacoes(conn, [r])[0]


def _revisar(
    publicacao_id: uuid.UUID, request: Request, info: OrgSessao, funcao: str, nota: str | None
) -> Publicacao:
    with session_tx(request, info) as conn:
        require_permission(conn, "portal.aprovar")
        args = {"i": publicacao_id, "n": nota}
        sql = f"SELECT workspace.{funcao}(:i{', :n' if funcao != 'portal_retirar' else ''})"
        ok = conn.execute(text(sql), args).scalar()
        if not ok:
            raise ApiError(409, "Publicação inexistente ou em estado incompatível.")
        audit.record(
            conn,
            f"portal.{funcao.removeprefix('portal_')}",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="publicacao",
            object_id=publicacao_id,
            request_id=_rid(request),
        )
        r = conn.execute(
            text("SELECT * FROM workspace.publications WHERE id = :i"), {"i": publicacao_id}
        ).one()
        return _publicacoes(conn, [r])[0]


@pub_router.post(
    "/{publicacao_id}/aprovar", response_model=Publicacao, summary="Aprovar e publicar"
)
def aprovar(
    publicacao_id: uuid.UUID, body: RevisaoPublicacaoIn, request: Request, info: OrgSessao
) -> Publicacao:
    return _revisar(publicacao_id, request, info, "portal_publicar", body.nota)


@pub_router.post("/{publicacao_id}/rejeitar", response_model=Publicacao, summary="Rejeitar")
def rejeitar(
    publicacao_id: uuid.UUID, body: RevisaoPublicacaoIn, request: Request, info: OrgSessao
) -> Publicacao:
    return _revisar(publicacao_id, request, info, "portal_rejeitar", body.nota)


@pub_router.post("/{publicacao_id}/retirar", response_model=Publicacao, summary="Retirar do ar")
def retirar(publicacao_id: uuid.UUID, request: Request, info: OrgSessao) -> Publicacao:
    return _revisar(publicacao_id, request, info, "portal_retirar", None)


# ================================================================== portal (sem login)


@publico_router.get(
    "/portais",
    response_model=list[PortalResumo],
    summary="Portais com publicações no ar (para o mapa do site e buscadores)",
)
def portais_publicados(request: Request) -> list[PortalResumo]:
    with anonymous_tx(request) as conn:
        rows = conn.execute(text("SELECT * FROM core.portais_publicados()")).all()
    return [PortalResumo(slug=r.slug, nome=r.nome, atualizado_em=r.atualizado_em) for r in rows]


@publico_router.get(
    "/{slug}", response_model=PortalOrganizacao, summary="Portal público da organização"
)
def portal(slug: str, request: Request) -> PortalOrganizacao:
    with anonymous_tx(request) as conn:
        pubs = conn.execute(
            text(
                "SELECT * FROM public_data.portal_publications WHERE organization_slug = :s "
                "ORDER BY published_at DESC LIMIT 100"
            ),
            {"s": slug},
        ).all()
        org = conn.execute(text("SELECT * FROM core.portal_organizacao(:s)"), {"s": slug}).first()
    if org is None:
        raise ApiError(404, "Portal não encontrado.")
    return PortalOrganizacao(
        nome=org.nome,
        tipo=org.tipo,
        municipio_ibge=org.municipio_ibge,
        cor_primaria=org.cor_primaria,
        tem_logo=org.tem_logo,
        publicacoes=[
            PublicacaoPublica(
                id=p.id,
                tipo=p.kind,
                titulo=p.title,
                projecao=p.projection,
                sha256=bytes(p.content_sha256).hex(),
                publicada_em=p.published_at,
            )
            for p in pubs
        ],
    )


@publico_router.get(
    "/{slug}/logo",
    response_class=Response,
    summary="Logo pública da organização",
    responses={200: {"content": {"image/png": {}, "image/jpeg": {}}}},
)
def logo_publica(slug: str, request: Request) -> Response:
    with anonymous_tx(request) as conn:
        org = conn.execute(text("SELECT * FROM core.portal_organizacao(:s)"), {"s": slug}).first()
    if org is None or not org.tem_logo:
        raise ApiError(404, "Logo não encontrada.")
    data = _storage(request).read(org.id, org.logo_storage_key)
    if hashlib.sha256(data).digest() != bytes(org.logo_sha256):
        raise ApiError(500, "Integridade da logo não confirmada.")
    return Response(
        data,
        media_type=org.logo_mime,
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=300"},
    )


# ================================================================== onboarding (sem login)


@onboarding_router.post(
    "/solicitacoes",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=dict[str, str],
    summary="Solicitar acesso institucional",
)
def solicitar_acesso(body: SolicitacaoIn, request: Request) -> dict[str, str]:
    enforce_rate_limit(
        request, "onboarding.solicitacao", client_ip(request), limit=5, window_seconds=3600
    )
    if not body.consentimento:
        raise ApiError(422, "É necessário consentir com o uso dos dados de contato para retorno.")
    try:
        cnpj = normalizar_cnpj(body.cnpj)
    except ValueError as exc:
        raise ApiError(422, "CNPJ inválido.", code="cnpj_invalido") from exc
    try:
        with anonymous_tx(request) as conn:
            conn.execute(
                text("SELECT core.registrar_solicitacao(:n, :t, :c, :m, :cn, :ce, :msg)"),
                {
                    "n": body.instituicao.strip(),
                    "t": body.tipo,
                    "c": cnpj,
                    "m": body.municipio_ibge,
                    "cn": body.contato_nome.strip(),
                    "ce": body.contato_email,
                    "msg": body.mensagem,
                },
            )
    except DBAPIError as exc:
        if isinstance(exc.orig, psycopg.errors.ForeignKeyViolation):
            raise ApiError(422, "Município não encontrado.") from exc
        raise
    return {
        "mensagem": "Solicitação recebida. A equipe da plataforma fará contato pelo e-mail "
        "informado; nenhum acesso é liberado antes da análise."
    }


# ================================================================== operação (monitoramento)


class MetricasOperacao(BaseModel):
    gerado_em: datetime
    banco: dict[str, Any]
    processo_api: dict[str, Any]
    limites_sugeridos: dict[str, str] = {
        "fila_mais_antiga_segundos": "> 1800 indica worker parado ou sobrecarregado",
        "leases_vencidos": "> 0 por mais de 10 min indica worker que caiu no meio de um job",
        "dead_letters_7d": "> 0 exige análise do último erro do job",
        "fontes.falhas_24h": "> 2 por fonte: verificar contrato/limite da fonte",
        "alertas.falhou": "> 0: verificar SMTP/WAHA",
        "p95_ms": "> 1500 em rotas de consulta: investigar queries lentas",
    }


@admin_router.get(
    "/operacao", response_model=MetricasOperacao, summary="Métricas de operação (monitoramento)"
)
def metricas_operacao(request: Request, info: AdminSessao) -> MetricasOperacao:
    with session_tx(request, info, platform_admin=True) as conn:
        banco = conn.execute(text("SELECT core.metricas_operacao()")).scalar_one()
    return MetricasOperacao(
        gerado_em=datetime.now(UTC),
        banco=banco,
        processo_api={"p95_ms": p95(), "amostras": len(LATENCIAS)},
    )
