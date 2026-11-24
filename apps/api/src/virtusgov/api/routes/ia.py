"""Assistente IA documental: configuração por organização (política + orçamento), perguntas
com citações verificadas, histórico e revisão humana, e indexação de documentos pendentes."""

import json
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import Connection, text

from virtusgov import audit
from virtusgov.api.context import (
    SessionInfo,
    auth,
    enforce_rate_limit,
    require_permission,
    session_tx,
    settings_of,
)
from virtusgov.api.errors import ApiError
from virtusgov.api.routes.dossies import _storage
from virtusgov.api.schemas import Entrada
from virtusgov.ia import (
    AVISO,
    POLITICA_TEXTO,
    POLITICA_VERSAO,
    ROTULOS_CLASSIFICACAO,
    assistente,
    indexacao,
    provedores,
)
from virtusgov.ia.assistente import Afirmacao, VerificacaoIA
from virtusgov.ids import new_id

router = APIRouter(prefix="/ia", tags=["assistente IA"])
OrgSessao = Annotated[SessionInfo, Depends(auth(require_org=True))]


class Politica(BaseModel):
    versao: str
    texto: str
    classificacoes: dict[str, str]


class ConfiguracaoIA(BaseModel):
    habilitada: bool
    politica_versao: str | None
    politica_atual: str
    aceita_em: datetime | None
    orcamento_mensal_usd: Decimal
    gasto_mes_usd: Decimal
    provedor_configurado: bool
    provedor: str | None
    modelo: str | None
    modo: Literal["extrativo", "provedor"]


class ConfiguracaoIn(Entrada):
    habilitada: bool
    aceite_politica: bool = Field(
        description="Obrigatório para habilitar: aceite da política vigente pelo admin."
    )
    orcamento_mensal_usd: Annotated[Decimal, Field(ge=0, le=100000, decimal_places=2)]


class PerguntaIn(Entrada):
    pergunta: Annotated[str, Field(min_length=3, max_length=2000)]
    dossie_id: uuid.UUID | None = None


class UsoIA(BaseModel):
    provedor: str
    modelo: str
    tokens_entrada: int
    tokens_saida: int
    custo_usd: Decimal


class RespostaIA(BaseModel):
    id: uuid.UUID
    pergunta: str
    dossie_id: uuid.UUID | None
    modo: Literal["extrativo", "provedor"]
    aviso: str
    verificacoes: list[VerificacaoIA]
    afirmacoes: list[Afirmacao]
    lacunas: list[str]
    alertas_seguranca: list[str]
    requer_revisao_humana: bool = True
    revisao_status: Literal["pendente", "revisada"]
    revisao_nota: str | None = None
    uso: UsoIA | None
    criado_em: datetime


class RevisaoRespostaIA(Entrada):
    nota: Annotated[str, Field(min_length=3, max_length=2000)]


class ReindexacaoOut(BaseModel):
    versoes: int
    indexadas: int
    sem_texto: int
    nao_suportadas: int
    falhas: int


def _provedor(request: Request) -> provedores.Provedor | None:
    """Provedor configurado no servidor (testes podem injetar um em `app.state.provedor_ia`)."""
    injetado: provedores.Provedor | None = getattr(request.app.state, "provedor_ia", None)
    return injetado or provedores.construir(settings_of(request))


def _rid(request: Request) -> str | None:
    rid: str | None = getattr(request.state, "request_id", None)
    return rid


def _config(conn: Connection) -> Any:
    return conn.execute(
        text("SELECT * FROM workspace.ai_settings WHERE organization_id = core.current_org_id()")
    ).first()


def _gasto(conn: Connection) -> Decimal:
    return Decimal(conn.execute(text("SELECT workspace.ia_gasto_mes()")).scalar_one())


def _resposta(r: Any) -> RespostaIA:
    corpo = r.response
    uso = None
    if r.mode == "provedor":
        uso = UsoIA(
            provedor=r.provider,
            modelo=r.model,
            tokens_entrada=r.input_tokens,
            tokens_saida=r.output_tokens,
            custo_usd=r.cost_usd,
        )
    return RespostaIA(
        id=r.id,
        pergunta=r.question,
        dossie_id=r.dossier_id,
        modo=r.mode,
        aviso=AVISO,
        verificacoes=corpo.get("verificacoes", []),
        afirmacoes=corpo.get("afirmacoes", []),
        lacunas=corpo.get("lacunas", []),
        alertas_seguranca=corpo.get("alertas", []),
        revisao_status=r.review_status,
        revisao_nota=r.review_note,
        uso=uso,
        criado_em=r.created_at,
    )


@router.get("/politica", response_model=Politica, summary="Política institucional de uso da IA")
def politica() -> Politica:
    return Politica(
        versao=POLITICA_VERSAO, texto=POLITICA_TEXTO, classificacoes=ROTULOS_CLASSIFICACAO
    )


@router.get("/configuracao", response_model=ConfiguracaoIA, summary="Situação da IA na organização")
def obter_configuracao(request: Request, info: OrgSessao) -> ConfiguracaoIA:
    prov = _provedor(request)
    configurado = prov is not None
    with session_tx(request, info) as conn:
        c = _config(conn)
        gasto = _gasto(conn)
    return ConfiguracaoIA(
        habilitada=bool(c and c.enabled),
        politica_versao=c.policy_version if c else None,
        politica_atual=POLITICA_VERSAO,
        aceita_em=c.accepted_at if c else None,
        orcamento_mensal_usd=c.monthly_budget_usd if c else Decimal("0.00"),
        gasto_mes_usd=gasto,
        provedor_configurado=configurado,
        provedor=prov.nome if prov else None,
        modelo=prov.modelo if prov else None,
        modo="provedor" if configurado else "extrativo",
    )


@router.put("/configuracao", response_model=ConfiguracaoIA, summary="Habilitar IA e orçamento")
def definir_configuracao(body: ConfiguracaoIn, request: Request, info: OrgSessao) -> ConfiguracaoIA:
    if body.habilitada and not body.aceite_politica:
        raise ApiError(
            422,
            "Para habilitar a IA é preciso aceitar a política institucional vigente.",
            code="politica_nao_aceita",
        )
    with session_tx(request, info) as conn:
        require_permission(conn, "ia.configurar")
        conn.execute(
            text(
                """
            INSERT INTO workspace.ai_settings (organization_id, enabled, policy_version,
                accepted_by, accepted_at, monthly_budget_usd, updated_at)
            VALUES (core.current_org_id(), :en,
                    CASE WHEN :aceite THEN CAST(:pv AS text) END,
                    CASE WHEN :aceite THEN core.current_user_id() END,
                    CASE WHEN :aceite THEN now() END, :orc, now())
            ON CONFLICT (organization_id) DO UPDATE SET enabled = EXCLUDED.enabled,
                policy_version = coalesce(EXCLUDED.policy_version,
                                          workspace.ai_settings.policy_version),
                accepted_by = coalesce(EXCLUDED.accepted_by, workspace.ai_settings.accepted_by),
                accepted_at = coalesce(EXCLUDED.accepted_at, workspace.ai_settings.accepted_at),
                monthly_budget_usd = EXCLUDED.monthly_budget_usd, updated_at = now()
            """
            ),
            {
                "en": body.habilitada,
                "aceite": body.aceite_politica,
                "pv": POLITICA_VERSAO,
                "orc": body.orcamento_mensal_usd,
            },
        )
        audit.record(
            conn,
            "ia.configuracao_alterada",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="ia",
            object_id=info.organization_id,
            request_id=_rid(request),
            metadata={
                "habilitada": body.habilitada,
                "politica": POLITICA_VERSAO if body.aceite_politica else None,
                "orcamento_usd": str(body.orcamento_mensal_usd),
            },
        )
    return obter_configuracao(request, info)


@router.post("/perguntas", response_model=RespostaIA, summary="Perguntar ao assistente")
def perguntar(body: PerguntaIn, request: Request, info: OrgSessao) -> RespostaIA:
    enforce_rate_limit(request, "ia.pergunta", str(info.user_id), limit=30, window_seconds=3600)
    with session_tx(request, info) as conn:
        require_permission(conn, "ia.usar")
        c = _config(conn)
        if not (c and c.enabled):
            raise ApiError(
                403,
                "O assistente IA não está habilitado nesta organização (aceite da política pelo "
                "administrador).",
                code="ia_desabilitada",
            )
        if c.policy_version != POLITICA_VERSAO:
            raise ApiError(
                403,
                "A política de uso da IA foi atualizada; o administrador precisa aceitá-la.",
                code="politica_desatualizada",
            )
        restante = max(Decimal(c.monthly_budget_usd) - _gasto(conn), Decimal("0"))
        try:
            res = assistente.responder(
                conn,
                pergunta=body.pergunta.strip(),
                dossie_id=body.dossie_id,
                provedor=_provedor(request),
                orcamento_restante=restante,
            )
        except assistente.DossieInexistente as exc:
            raise ApiError(404, "Dossiê não encontrado.") from exc
        corpo = {
            "verificacoes": [v.model_dump(mode="json") for v in res.verificacoes],
            "afirmacoes": [a.model_dump(mode="json") for a in res.afirmacoes],
            "lacunas": res.lacunas,
            "alertas": res.alertas,
        }
        r = conn.execute(
            text(
                """
            INSERT INTO workspace.ai_requests (id, organization_id, user_id, dossier_id, question,
                mode, provider, model, response, input_tokens, output_tokens, cost_usd)
            VALUES (:id, core.current_org_id(), core.current_user_id(), :dos, :q, :modo, :prov,
                    :mod, CAST(:resp AS jsonb), :ti, :to, :custo)
            RETURNING *
            """
            ),
            {
                "id": new_id(),
                "dos": res.dossie_id,
                "q": body.pergunta.strip(),
                "modo": res.modo,
                "prov": res.provedor,
                "mod": res.modelo,
                "resp": json.dumps(corpo, ensure_ascii=False),
                "ti": res.tokens_entrada,
                "to": res.tokens_saida,
                "custo": res.custo_usd,
            },
        ).one()
        # Auditoria sem conteúdo da pergunta/resposta (ficam só no registro privado).
        audit.record(
            conn,
            "ia.pergunta",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="pergunta_ia",
            object_id=r.id,
            request_id=_rid(request),
            metadata={
                "modo": res.modo,
                "tokens": res.tokens_entrada + res.tokens_saida,
                "custo_usd": str(res.custo_usd),
                "alertas": len(res.alertas),
            },
        )
    return _resposta(r)


@router.get("/perguntas", response_model=list[RespostaIA], summary="Histórico de perguntas")
def historico(
    request: Request,
    info: OrgSessao,
    limite: Annotated[int, Query(ge=1, le=100)] = 30,
) -> list[RespostaIA]:
    """Próprias perguntas; quem revisa (ia.revisar) ou audita vê as da organização (RLS)."""
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text(
                "SELECT * FROM workspace.ai_requests ORDER BY created_at DESC, id DESC LIMIT :lim"
            ),
            {"lim": limite},
        ).all()
    return [_resposta(r) for r in rows]


@router.post(
    "/perguntas/{pergunta_id}/revisao", response_model=RespostaIA, summary="Registrar revisão"
)
def revisar(
    pergunta_id: uuid.UUID, body: RevisaoRespostaIA, request: Request, info: OrgSessao
) -> RespostaIA:
    with session_tx(request, info) as conn:
        require_permission(conn, "ia.revisar")
        r = conn.execute(
            text(
                """
            UPDATE workspace.ai_requests SET review_status = 'revisada',
                reviewed_by = core.current_user_id(), reviewed_at = now(), review_note = :n
             WHERE id = :i RETURNING *
            """
            ),
            {"i": pergunta_id, "n": body.nota.strip()},
        ).first()
        if r is None:
            raise ApiError(404, "Pergunta não encontrada.")
        audit.record(
            conn,
            "ia.revisao",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="pergunta_ia",
            object_id=pergunta_id,
            request_id=_rid(request),
        )
    return _resposta(r)


@router.post("/indexar", response_model=ReindexacaoOut, summary="Indexar documentos pendentes")
def indexar(request: Request, info: OrgSessao) -> ReindexacaoOut:
    if info.organization_id is None:
        raise ApiError(403, "Selecione uma organização.")
    with session_tx(request, info) as conn:
        require_permission(conn, "buscas.gerenciar")
        res = indexacao.indexar_pendentes(conn, _storage(request), info.organization_id)
    return ReindexacaoOut(**res.__dict__)
