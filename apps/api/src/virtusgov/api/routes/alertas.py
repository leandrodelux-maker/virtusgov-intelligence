"""Alertas (assinaturas opt-in, eventos verificáveis, registro de entregas, descadastro) e o
relatório de alertas por período com fontes e ressalvas.

Regras: só o próprio usuário gerencia suas assinaturas (RLS); eventos vêm apenas de fontes
ativas com contrato verificado; o descadastro por link não exige login e é idempotente.
"""

import hashlib
import json
import uuid
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Any, Literal
from zoneinfo import ZoneInfo, available_timezones

import psycopg
from fastapi import APIRouter, Depends, Query, Request, Response, status
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import Connection, text
from sqlalchemy.exc import DBAPIError

from virtusgov import audit
from virtusgov.alertas import ROTULOS_EVENTO, TIPOS_EVENTO
from virtusgov.alertas.envio import token_descadastro
from virtusgov.api.context import (
    SessionInfo,
    anonymous_tx,
    auth,
    client_ip,
    enforce_rate_limit,
    require_permission,
    session_tx,
    settings_of,
)
from virtusgov.api.errors import ApiError
from virtusgov.api.schemas import Entrada
from virtusgov.exports import csv_bytes
from virtusgov.ids import new_id
from virtusgov.security.tokens import hash_token

router = APIRouter(prefix="/alertas", tags=["alertas"])
relatorios_router = APIRouter(prefix="/relatorios", tags=["relatórios"])
OrgSessao = Annotated[SessionInfo, Depends(auth(require_org=True))]

TipoEvento = Literal[
    "emenda.documento",
    "sancao.registro",
    "convenio.registro",
    "convenio.vigencia",
    "pncp.contratacao",
]
FUSO_RELATORIO = "America/Sao_Paulo"
# Fonte de que cada tipo de evento depende (para ressalvas de cobertura).
FONTE_DO_TIPO = {
    "emenda.documento": "cgu.api",
    "sancao.registro": "cgu.api",
    "convenio.registro": "cgu.api",
    "convenio.vigencia": "cgu.api",
    "pncp.contratacao": "pncp.consulta",
}
_FUSOS = frozenset(z for z in available_timezones() if "/" in z)


# ------------------------------------------------------------------ modelos


class TipoEventoAlerta(BaseModel):
    codigo: str
    descricao: str
    fonte: str


class Verificacao(BaseModel):
    registro_id: uuid.UUID
    versao: int
    sha256: str


class EventoAlerta(BaseModel):
    id: uuid.UUID
    tipo: str
    mudanca: str
    titulo: str
    detalhes: dict[str, Any]
    municipio_ibge: str | None
    sujeito: str | None
    link_oficial: str | None
    data_referencia: date | None
    detectado_em: datetime
    fonte_codigo: str
    fonte_nome: str
    verificacao: Verificacao


class AssinaturaIn(Entrada):
    nome: Annotated[str, Field(min_length=3, max_length=120)]
    tipos: Annotated[list[TipoEvento], Field(min_length=1, max_length=5)]
    municipio_ibge: Annotated[str | None, Field(pattern=r"^[0-9]{7}$")] = None
    sujeito: Annotated[str | None, Field(pattern=r"^[0-9A-Z./-]{4,40}$")] = None
    canal: Literal["email", "whatsapp"] = "email"
    telefone: Annotated[str | None, Field(pattern=r"^[0-9]{12,13}$")] = None
    consentimento_whatsapp: bool = False
    frequencia: Literal["imediata", "diaria", "semanal"]
    hora_envio: Annotated[int, Field(ge=0, le=23)] = 8
    dia_semana: Annotated[int, Field(ge=1, le=7)] = 1
    fuso: str = FUSO_RELATORIO

    @field_validator("tipos")
    @classmethod
    def _sem_repeticao(cls, v: list[str]) -> list[str]:
        if len(set(v)) != len(v):
            raise ValueError("tipos repetidos")
        return v

    @field_validator("fuso")
    @classmethod
    def _fuso_valido(cls, v: str) -> str:
        if v not in _FUSOS:
            raise ValueError("fuso horário desconhecido (use o formato Região/Cidade)")
        return v

    @model_validator(mode="after")
    def _canal(self) -> AssinaturaIn:
        if self.canal == "whatsapp" and (not self.telefone or not self.consentimento_whatsapp):
            raise ValueError("WhatsApp exige telefone e consentimento explícito")
        if self.canal == "email" and self.telefone:
            raise ValueError("telefone só é usado no canal WhatsApp")
        return self


class AssinaturaPatch(Entrada):
    nome: Annotated[str | None, Field(min_length=3, max_length=120)] = None
    ativa: bool | None = None
    tipos: Annotated[list[TipoEvento] | None, Field(min_length=1, max_length=5)] = None
    frequencia: Literal["imediata", "diaria", "semanal"] | None = None
    hora_envio: Annotated[int | None, Field(ge=0, le=23)] = None
    dia_semana: Annotated[int | None, Field(ge=1, le=7)] = None
    fuso: str | None = None

    @field_validator("fuso")
    @classmethod
    def _fuso_valido(cls, v: str | None) -> str | None:
        if v is not None and v not in _FUSOS:
            raise ValueError("fuso horário desconhecido (use o formato Região/Cidade)")
        return v


class AssinaturaOut(BaseModel):
    id: uuid.UUID
    nome: str
    tipos: list[str]
    municipio_ibge: str | None
    sujeito: str | None
    canal: str
    telefone_final: str | None = Field(description="Só os 4 últimos dígitos (WhatsApp).")
    frequencia: str
    hora_envio: int
    dia_semana: int
    fuso: str
    ativa: bool
    descadastrada_em: datetime | None
    criada_em: datetime


class EntregaOut(BaseModel):
    id: uuid.UUID
    assinatura_id: uuid.UUID
    tipo: str
    canal: str
    status: str
    tentativas: int
    eventos: int
    ultimo_erro: str | None
    motivo_cancelamento: str | None
    proxima_tentativa_em: datetime | None
    enviada_em: datetime | None
    criada_em: datetime


class DescadastroIn(Entrada):
    token: Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]


class DescadastroOut(BaseModel):
    descadastrado: bool
    mensagem: str


class FonteRelatorio(BaseModel):
    codigo: str
    nome: str
    publicador: str
    status: str
    contrato_verificado_em: datetime | None
    ultima_sincronizacao_ok: datetime | None
    tipos_de_evento: list[str]


class ContagemTipo(BaseModel):
    tipo: str
    descricao: str
    quantidade: int


class EntregasResumo(BaseModel):
    escopo: Literal["organizacao", "proprias"]
    enviadas: int
    pendentes: int
    falhas: int
    canceladas: int


class RelatorioAlertas(BaseModel):
    inicio: date
    fim: date
    fuso: str
    gerado_em: datetime
    sha256: str = Field(description="Hash do conteúdo (sem `gerado_em`): mesma consulta → mesmo.")
    eventos_por_tipo: list[ContagemTipo]
    eventos: list[EventoAlerta]
    eventos_truncados: bool
    entregas: EntregasResumo
    fontes: list[FonteRelatorio]
    ressalvas: list[str]


# ------------------------------------------------------------------ auxiliares

_EVENTO_SQL = """
    SELECT e.*, src.code AS fonte_codigo, src.name AS fonte_nome
      FROM public_data.change_events e
      JOIN public_data.sources src ON src.id = e.source_id
"""
_CONTAGEM_SQL = "SELECT e.event_type, count(*) AS n FROM public_data.change_events e"
# Cobertura da organização ativa: municípios vinculados + município de referência.
_COBERTURA = """
    e.municipality_code IN (
        SELECT om.municipality_code FROM core.organization_municipalities om
         WHERE om.organization_id = core.current_org_id()
        UNION
        SELECT o.municipality_code_ibge FROM core.organizations o
         WHERE o.id = core.current_org_id() AND o.municipality_code_ibge IS NOT NULL)
"""


def _evento(r: Any) -> EventoAlerta:
    return EventoAlerta(
        id=r.id,
        tipo=r.event_type,
        mudanca=r.change,
        titulo=r.title,
        detalhes=r.details,
        municipio_ibge=r.municipality_code,
        sujeito=r.subject_code,
        link_oficial=r.official_url,
        data_referencia=r.reference_date,
        detectado_em=r.detected_at,
        fonte_codigo=r.fonte_codigo,
        fonte_nome=r.fonte_nome,
        verificacao=Verificacao(
            registro_id=r.source_record_id,
            versao=r.record_version,
            sha256=bytes(r.payload_hash).hex(),
        ),
    )


def _assinatura(r: Any) -> AssinaturaOut:
    return AssinaturaOut(
        id=r.id,
        nome=r.name,
        tipos=list(r.event_types),
        municipio_ibge=r.municipality_code,
        sujeito=r.subject_code,
        canal=r.channel,
        telefone_final=r.destination[-4:] if r.destination else None,
        frequencia=r.frequency,
        hora_envio=r.send_hour,
        dia_semana=r.weekday,
        fuso=r.timezone,
        ativa=r.active,
        descadastrada_em=r.opted_out_at,
        criada_em=r.created_at,
    )


def _rid(request: Request) -> str | None:
    rid: str | None = getattr(request.state, "request_id", None)
    return rid


def _buscar_assinatura(conn: Connection, assinatura_id: uuid.UUID) -> Any:
    r = conn.execute(
        text("SELECT * FROM workspace.alert_subscriptions WHERE id = :i"), {"i": assinatura_id}
    ).first()
    if r is None:
        raise ApiError(404, "Assinatura não encontrada.")
    return r


# ------------------------------------------------------------------ rotas: alertas


@router.get("/tipos", response_model=list[TipoEventoAlerta], summary="Tipos de evento disponíveis")
def tipos() -> list[TipoEventoAlerta]:
    return [
        TipoEventoAlerta(codigo=t, descricao=ROTULOS_EVENTO[t], fonte=FONTE_DO_TIPO[t])
        for t in TIPOS_EVENTO
    ]


@router.get("/eventos", response_model=list[EventoAlerta], summary="Eventos recentes verificáveis")
def eventos(
    request: Request,
    info: OrgSessao,
    municipio_ibge: Annotated[str | None, Query(pattern=r"^[0-9]{7}$")] = None,
    tipo: TipoEvento | None = None,
    limite: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[EventoAlerta]:
    """Sem município, mostra os eventos da cobertura da organização ativa."""
    with session_tx(request, info) as conn:
        require_permission(conn, "dados.ler")
        rows = conn.execute(
            text(
                _EVENTO_SQL
                + " WHERE (CAST(:tipo AS text) IS NULL OR e.event_type = :tipo) AND "
                + ("e.municipality_code = :mun" if municipio_ibge else _COBERTURA)
                + " ORDER BY e.seq DESC LIMIT :lim"
            ),
            {"tipo": tipo, "mun": municipio_ibge, "lim": limite},
        ).all()
    return [_evento(r) for r in rows]


@router.get("/assinaturas", response_model=list[AssinaturaOut], summary="Minhas assinaturas")
def listar_assinaturas(request: Request, info: OrgSessao) -> list[AssinaturaOut]:
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text(
                "SELECT * FROM workspace.alert_subscriptions "
                "ORDER BY created_at DESC, id DESC LIMIT 200"
            )
        ).all()
    return [_assinatura(r) for r in rows]


@router.post(
    "/assinaturas",
    response_model=AssinaturaOut,
    status_code=status.HTTP_201_CREATED,
    summary="Assinar alertas (opt-in)",
)
def criar_assinatura(request: Request, body: AssinaturaIn, info: OrgSessao) -> AssinaturaOut:
    settings = settings_of(request)
    if body.canal == "whatsapp" and not settings.waha_enabled:
        raise ApiError(
            422,
            "Canal WhatsApp não habilitado nesta instalação (requer instância WAHA autorizada).",
            code="canal_indisponivel",
        )
    assinatura_id = new_id()
    token = token_descadastro(settings.secret_bytes, assinatura_id)
    try:
        with session_tx(request, info) as conn:
            require_permission(conn, "alertas.receber")
            r = conn.execute(
                text(
                    """
                INSERT INTO workspace.alert_subscriptions (id, organization_id, user_id, name,
                    event_types, municipality_code, subject_code, channel, destination,
                    consent_at, frequency, send_hour, weekday, timezone, optout_token_hash,
                    event_watermark)
                VALUES (:id, core.current_org_id(), core.current_user_id(), :nome, :tipos, :mun,
                        :suj, :canal, :tel, CASE WHEN :canal = 'whatsapp' THEN now() END,
                        :freq, :hora, :dia, :fuso, :h,
                        (SELECT coalesce(max(seq), 0) FROM public_data.change_events))
                RETURNING *
                """
                ),
                {
                    "id": assinatura_id,
                    "nome": body.nome.strip(),
                    "tipos": list(body.tipos),
                    "mun": body.municipio_ibge,
                    "suj": body.sujeito,
                    "canal": body.canal,
                    "tel": body.telefone,
                    "freq": body.frequencia,
                    "hora": body.hora_envio,
                    "dia": body.dia_semana,
                    "fuso": body.fuso,
                    "h": hash_token(token),
                },
            ).one()
            audit.record(
                conn,
                "alerta.assinatura_criada",
                actor=info.user_id,
                organization=info.organization_id,
                object_type="assinatura_alerta",
                object_id=assinatura_id,
                request_id=_rid(request),
                metadata={"tipos": list(body.tipos), "canal": body.canal},
            )
    except DBAPIError as exc:
        if isinstance(exc.orig, psycopg.errors.ForeignKeyViolation):
            raise ApiError(422, "Município não encontrado.", code="municipio_invalido") from exc
        raise
    return _assinatura(r)


@router.patch(
    "/assinaturas/{assinatura_id}", response_model=AssinaturaOut, summary="Alterar assinatura"
)
def alterar_assinatura(
    assinatura_id: uuid.UUID, body: AssinaturaPatch, request: Request, info: OrgSessao
) -> AssinaturaOut:
    campos = body.model_dump(exclude_none=True)
    if not campos:
        raise ApiError(422, "Informe ao menos um campo para alterar.")
    with session_tx(request, info) as conn:
        atual = _buscar_assinatura(conn, assinatura_id)
        if atual.opted_out_at is not None and campos.get("ativa"):
            raise ApiError(
                409,
                "Assinatura descadastrada pelo link do e-mail; crie uma nova para voltar a "
                "receber.",
                code="descadastrada",
            )
        colunas = {
            "nome": "name",
            "ativa": "active",
            "tipos": "event_types",
            "frequencia": "frequency",
            "hora_envio": "send_hour",
            "dia_semana": "weekday",
            "fuso": "timezone",
        }
        sets = ", ".join(f"{colunas[k]} = :{k}" for k in campos)
        r = conn.execute(
            text(
                f"UPDATE workspace.alert_subscriptions SET {sets}, updated_at = now() "  # noqa: S608 — colunas de lista fixa
                "WHERE id = :id RETURNING *"
            ),
            {**campos, "id": assinatura_id},
        ).one()
        audit.record(
            conn,
            "alerta.assinatura_alterada",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="assinatura_alerta",
            object_id=assinatura_id,
            request_id=_rid(request),
            metadata={"campos": sorted(campos)},
        )
    return _assinatura(r)


@router.delete(
    "/assinaturas/{assinatura_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Excluir assinatura (e seu registro de entregas)",
)
def excluir_assinatura(assinatura_id: uuid.UUID, request: Request, info: OrgSessao) -> Response:
    with session_tx(request, info) as conn:
        _buscar_assinatura(conn, assinatura_id)
        conn.execute(
            text("DELETE FROM workspace.alert_subscriptions WHERE id = :i"), {"i": assinatura_id}
        )
        audit.record(
            conn,
            "alerta.assinatura_excluida",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="assinatura_alerta",
            object_id=assinatura_id,
            request_id=_rid(request),
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/entregas", response_model=list[EntregaOut], summary="Registro de entregas")
def entregas(
    request: Request,
    info: OrgSessao,
    assinatura_id: uuid.UUID | None = None,
    limite: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[EntregaOut]:
    """Próprias entregas; quem tem `auditoria.ler` vê as da organização (RLS)."""
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text(
                """
            SELECT * FROM workspace.alert_notifications
             WHERE CAST(:s AS uuid) IS NULL OR subscription_id = :s
             ORDER BY created_at DESC, id DESC LIMIT :lim
            """
            ),
            {"s": assinatura_id, "lim": limite},
        ).all()
    return [
        EntregaOut(
            id=r.id,
            assinatura_id=r.subscription_id,
            tipo=r.kind,
            canal=r.channel,
            status=r.status,
            tentativas=r.attempts,
            eventos=len(r.event_ids),
            ultimo_erro=r.last_error,
            motivo_cancelamento=r.cancel_reason,
            proxima_tentativa_em=r.next_attempt_at
            if r.status in ("pendente", "falha_temporaria")
            else None,
            enviada_em=r.sent_at,
            criada_em=r.created_at,
        )
        for r in rows
    ]


@router.post(
    "/descadastrar",
    response_model=DescadastroOut,
    summary="Descadastrar pelo link do e-mail (sem login)",
)
def descadastrar(request: Request, body: DescadastroIn) -> DescadastroOut:
    enforce_rate_limit(
        request, "alertas.descadastro", client_ip(request), limit=20, window_seconds=600
    )
    with anonymous_tx(request) as conn:
        ok = conn.execute(
            text("SELECT workspace.alertas_descadastrar(:h)"), {"h": hash_token(body.token)}
        ).scalar_one()
    if not ok:
        raise ApiError(404, "Link de descadastro inválido.", code="token_invalido")
    return DescadastroOut(
        descadastrado=True,
        mensagem="Pronto: você não receberá mais alertas desta assinatura. "
        "As demais assinaturas não foram alteradas.",
    )


# ------------------------------------------------------------------ relatório


def _periodo_utc(inicio: date, fim: date) -> tuple[datetime, datetime]:
    if fim < inicio:
        raise ApiError(422, "A data final deve ser igual ou posterior à inicial.")
    if (fim - inicio).days > 366:
        raise ApiError(422, "Período máximo de 366 dias.")
    fuso = ZoneInfo(FUSO_RELATORIO)
    de = datetime.combine(inicio, time.min, tzinfo=fuso).astimezone(UTC)
    ate = datetime.combine(fim + timedelta(days=1), time.min, tzinfo=fuso).astimezone(UTC)
    return de, ate


def _montar_relatorio(conn: Connection, inicio: date, fim: date) -> RelatorioAlertas:
    de, ate = _periodo_utc(inicio, fim)
    params = {"de": de, "ate": ate}
    filtro = f" WHERE e.detected_at >= :de AND e.detected_at < :ate AND {_COBERTURA}"
    linhas = conn.execute(text(_EVENTO_SQL + filtro + " ORDER BY e.seq LIMIT 501"), params).all()
    contagens: dict[str, int] = {
        r.event_type: int(r.n)
        for r in conn.execute(text(_CONTAGEM_SQL + filtro + " GROUP BY 1"), params)
    }
    org_inteira = bool(
        conn.execute(text("SELECT core.current_has_permission('auditoria.ler')")).scalar()
    )
    ent = conn.execute(
        text(
            """
        SELECT count(*) FILTER (WHERE status = 'enviado') AS enviadas,
               count(*) FILTER (WHERE status IN ('pendente', 'enviando', 'falha_temporaria'))
                   AS pendentes,
               count(*) FILTER (WHERE status = 'falhou') AS falhas,
               count(*) FILTER (WHERE status = 'cancelado') AS canceladas
          FROM workspace.alert_notifications
         WHERE created_at >= :de AND created_at < :ate
        """
        ),
        params,
    ).one()
    fontes_rows = conn.execute(
        text(
            """
        SELECT s.code, s.name, s.publisher, s.status, s.contract_verified_at,
               (SELECT max(r.finished_at) FROM ingestion.sync_runs r
                 WHERE r.source_id = s.id AND r.status = 'sucesso') AS ultima_ok
          FROM public_data.sources s WHERE s.code = ANY(:codigos) ORDER BY s.code
        """
        ),
        {"codigos": sorted(set(FONTE_DO_TIPO.values()))},
    ).all()
    fontes = [
        FonteRelatorio(
            codigo=f.code,
            nome=f.name,
            publicador=f.publisher,
            status=f.status,
            contrato_verificado_em=f.contract_verified_at,
            ultima_sincronizacao_ok=f.ultima_ok,
            tipos_de_evento=[t for t in TIPOS_EVENTO if FONTE_DO_TIPO[t] == f.code],
        )
        for f in fontes_rows
    ]
    ressalvas = [
        "Relatório informativo baseado em dados oficiais; não constitui parecer jurídico nem "
        "autoriza despesa.",
        "Eventos são contados pela data de detecção no VirtusGov (fuso America/Sao_Paulo); a "
        "data do fato oficial está em 'data de referência'.",
        "Só fontes ativas com contrato verificado geram eventos; ausência de eventos não "
        "significa ausência de fatos.",
        "Escopo: municípios vinculados à organização (cobertura) e município de referência.",
    ]
    for f in fontes:
        if f.status != "ativo":
            ressalvas.append(
                f"Fonte {f.nome} não está ativa ({f.status}): eventos de "
                f"{', '.join(f.tipos_de_evento)} não são gerados no período."
            )
        elif f.ultima_sincronizacao_ok is None:
            ressalvas.append(f"Fonte {f.nome} ainda não teve sincronização bem-sucedida.")
        elif f.ultima_sincronizacao_ok < ate:
            ressalvas.append(
                f"Última sincronização bem-sucedida de {f.nome}: "
                f"{f.ultima_sincronizacao_ok.astimezone(ZoneInfo(FUSO_RELATORIO)):%d/%m/%Y %H:%M}"
                "; fatos posteriores não estão refletidos."
            )
    if not org_inteira:
        ressalvas.append(
            "Entregas: contagem apenas das suas assinaturas (sem permissão de auditoria)."
        )
    truncado = len(linhas) > 500
    eventos_out = [_evento(r) for r in linhas[:500]]
    if truncado:
        ressalvas.append("Lista limitada a 500 eventos; as contagens por tipo são completas.")
    corpo: dict[str, Any] = {
        "inicio": inicio,
        "fim": fim,
        "fuso": FUSO_RELATORIO,
        "eventos_por_tipo": [
            ContagemTipo(tipo=t, descricao=ROTULOS_EVENTO[t], quantidade=int(contagens.get(t, 0)))
            for t in TIPOS_EVENTO
        ],
        "eventos": eventos_out,
        "eventos_truncados": truncado,
        "entregas": EntregasResumo(
            escopo="organizacao" if org_inteira else "proprias",
            enviadas=ent.enviadas,
            pendentes=ent.pendentes,
            falhas=ent.falhas,
            canceladas=ent.canceladas,
        ),
        "fontes": fontes,
        "ressalvas": ressalvas,
    }
    sha = hashlib.sha256(
        json.dumps(
            {k: _jsonavel(v) for k, v in corpo.items()}, sort_keys=True, ensure_ascii=False
        ).encode()
    ).hexdigest()
    return RelatorioAlertas(gerado_em=datetime.now(UTC), sha256=sha, **corpo)


def _jsonavel(v: Any) -> Any:
    if isinstance(v, BaseModel):
        return v.model_dump(mode="json")
    if isinstance(v, list):
        return [_jsonavel(x) for x in v]
    if isinstance(v, date):
        return v.isoformat()
    return v


def _registrar_execucao(
    conn: Connection, formato: str, params: dict[str, str], sha256: bytes, linhas: int
) -> None:
    conn.execute(
        text(
            """
        INSERT INTO workspace.report_runs (id, organization_id, created_by, kind, format, params,
            content_sha256, row_count)
        VALUES (:id, core.current_org_id(), core.current_user_id(), 'alertas', :f,
                CAST(:p AS jsonb), :h, :n)
        """
        ),
        {
            "id": new_id(),
            "f": formato,
            "p": json.dumps(params),
            "h": sha256,
            "n": linhas,
        },
    )


@relatorios_router.get(
    "/alertas", response_model=RelatorioAlertas, summary="Relatório de alertas por período"
)
def relatorio_alertas(
    request: Request, info: OrgSessao, inicio: date, fim: date
) -> RelatorioAlertas:
    with session_tx(request, info) as conn:
        require_permission(conn, "dados.ler")
        rel = _montar_relatorio(conn, inicio, fim)
        _registrar_execucao(
            conn,
            "json",
            {"inicio": inicio.isoformat(), "fim": fim.isoformat()},
            bytes.fromhex(rel.sha256),
            len(rel.eventos),
        )
    return rel


@relatorios_router.get(
    "/alertas.csv",
    summary="Relatório de alertas por período (CSV)",
    response_class=Response,
    responses={200: {"content": {"text/csv": {}}}},
)
def relatorio_alertas_csv(request: Request, info: OrgSessao, inicio: date, fim: date) -> Response:
    with session_tx(request, info) as conn:
        require_permission(conn, "dados.ler")
        rel = _montar_relatorio(conn, inicio, fim)
        linhas: list[list[Any]] = [
            [
                e.detectado_em.astimezone(ZoneInfo(FUSO_RELATORIO)),
                e.tipo,
                e.mudanca,
                e.titulo,
                e.municipio_ibge,
                e.sujeito,
                e.data_referencia,
                e.fonte_nome,
                e.link_oficial,
                str(e.verificacao.registro_id),
                e.verificacao.versao,
                e.verificacao.sha256,
            ]
            for e in rel.eventos
        ]
        linhas += [[], ["Ressalvas"]] + [[r] for r in rel.ressalvas]
        linhas += [[], ["Fontes"]] + [
            [f.nome, f.publicador, f.status, f.ultima_sincronizacao_ok] for f in rel.fontes
        ]
        conteudo = csv_bytes(
            [
                "Detectado em (Brasília)",
                "Tipo",
                "Mudança",
                "Título",
                "Município (IBGE)",
                "Sujeito",
                "Data de referência",
                "Fonte",
                "Link oficial",
                "Registro",
                "Versão",
                "SHA-256",
            ],
            linhas,
        )
        _registrar_execucao(
            conn,
            "csv",
            {"inicio": inicio.isoformat(), "fim": fim.isoformat()},
            hashlib.sha256(conteudo).digest(),
            len(rel.eventos),
        )
    nome = f"alertas-{inicio:%Y%m%d}-{fim:%Y%m%d}.csv"
    return Response(
        conteudo,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{nome}"'},
    )
