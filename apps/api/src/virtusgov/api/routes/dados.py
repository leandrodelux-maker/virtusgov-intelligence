"""Dados públicos consolidados (territórios) e Central de Integrações.

Consulta sempre o PostgreSQL (cache persistente); nenhuma rota chama a fonte externa durante a
interação do usuário. Sincronização manual é restrita ao admin da plataforma, auditada e
deduplicada na fila.
"""

import uuid
from datetime import date, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Path, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import Row, text

from virtusgov import audit
from virtusgov.api.context import SessionInfo, auth, session_tx
from virtusgov.api.errors import ApiError
from virtusgov.api.schemas import Entrada
from virtusgov.ingestion import cgu, cgu_download, ibge, pncp, siconfi, transferegov
from virtusgov.ingestion.ibge import normalize_name
from virtusgov.queue import jobs

router = APIRouter(tags=["dados públicos"])
Sessao = Annotated[SessionInfo, Depends(auth())]
AdminSessao = Annotated[SessionInfo, Depends(auth(platform_admin=True))]

# Fontes com sincronização disponível nesta versão (tipo de job por código de fonte).
JOB_POR_FONTE = {
    ibge.SOURCE_CODE: ibge.JOB_TYPE,
    cgu.SOURCE_CODE: cgu.JOB_TYPE,
    pncp.SOURCE_CODE: pncp.JOB_TYPE,
    siconfi.SOURCE_CODE: siconfi.JOB_TYPE,
    cgu_download.SOURCE_CODE: cgu_download.JOB_TYPE,
    transferegov.SOURCE_CODE: transferegov.JOB_TYPE,
}


class ProvenienciaTerritorio(BaseModel):
    fonte: str
    url: str | None
    coletado_em: datetime | None
    versao: int | None


class MunicipioOut(BaseModel):
    codigo_ibge: str
    nome: str
    uf: str
    uf_nome: str
    microrregiao: str | None
    regiao_imediata: str | None
    regiao_intermediaria: str | None
    proveniencia: ProvenienciaTerritorio


class ExecucaoOut(BaseModel):
    id: uuid.UUID
    conjunto: str
    status: str
    iniciada_em: datetime
    finalizada_em: datetime | None
    vistos: int
    novos: int
    alterados: int
    inalterados: int
    erro: str | None


class IntegracaoOut(BaseModel):
    codigo: str
    nome: str
    orgao: str
    documentacao: str
    autenticacao: str
    status: str
    contrato_verificado_em: datetime | None
    sincronizacao_disponivel: bool
    ultima_sincronizacao_sucesso: datetime | None
    ultima_execucao: ExecucaoOut | None
    observacoes: str | None


class SincronizarIn(Entrada):
    ufs: list[Annotated[str, Field(pattern=r"^[0-9]{2}$")]] | None = Field(
        default=None, max_length=27
    )
    ano: Annotated[int | None, Field(ge=1990, le=2100)] = None
    codigo_emenda: Annotated[str | None, Field(pattern=r"^[0-9A-Za-z]{1,40}$")] = None
    municipio_ibge: Annotated[str | None, Field(pattern=r"^[0-9]{7}$")] = None
    data_inicial: date | None = None
    data_final: date | None = None
    exercicio: Annotated[int | None, Field(ge=2000, le=2100)] = None
    periodo: Annotated[int | None, Field(ge=1, le=6)] = None
    anexo: Annotated[str | None, Field(max_length=60)] = None


class SincronizacaoOut(BaseModel):
    job_id: uuid.UUID | None
    enfileirado: bool
    mensagem: str


_MUNICIPIO_SQL = """
    SELECT m.code_ibge, m.name, s.acronym, s.name AS uf_nome, m.microregion_name,
           m.immediate_region_name, m.intermediate_region_name,
           src.name AS fonte, src.docs_url, r.fetched_at, r.version
      FROM public_data.municipalities m
      JOIN public_data.states s ON s.code = m.state_code
      LEFT JOIN public_data.source_records r ON r.id = m.source_record_id
      LEFT JOIN public_data.sources src ON src.id = r.source_id
"""


def _municipio(r: Row[Any]) -> MunicipioOut:
    return MunicipioOut(
        codigo_ibge=r.code_ibge,
        nome=r.name,
        uf=r.acronym,
        uf_nome=r.uf_nome,
        microrregiao=r.microregion_name,
        regiao_imediata=r.immediate_region_name,
        regiao_intermediaria=r.intermediate_region_name,
        proveniencia=ProvenienciaTerritorio(
            fonte=r.fonte or "não informada",
            url=r.docs_url,
            coletado_em=r.fetched_at,
            versao=r.version,
        ),
    )


@router.get("/municipios", response_model=list[MunicipioOut], summary="Buscar municípios")
def listar_municipios(
    request: Request,
    info: Sessao,
    uf: Annotated[str | None, Query(pattern=r"^[A-Za-z]{2}$")] = None,
    busca: Annotated[str | None, Query(min_length=2, max_length=80)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[MunicipioOut]:
    termo = normalize_name(busca) if busca else None
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text(
                _MUNICIPIO_SQL
                + """
                 WHERE (CAST(:uf AS text) IS NULL OR s.acronym = upper(:uf))
                   AND (CAST(:t AS text) IS NULL OR m.name_normalized LIKE :t || '%'
                        OR m.name_normalized LIKE '% ' || :t || '%')
                 ORDER BY m.name_normalized LIMIT :lim
                """
            ),
            {"uf": uf, "t": termo, "lim": limit},
        ).all()
    return [_municipio(r) for r in rows]


@router.get("/municipios/{codigo_ibge}", response_model=MunicipioOut, summary="Município")
def obter_municipio(
    codigo_ibge: Annotated[str, Path(pattern=r"^[0-9]{7}$")], request: Request, info: Sessao
) -> MunicipioOut:
    with session_tx(request, info) as conn:
        row = conn.execute(
            text(_MUNICIPIO_SQL + " WHERE m.code_ibge = :c"), {"c": codigo_ibge}
        ).first()
    if row is None:
        raise ApiError(404, "Município não encontrado na base consolidada.")
    return _municipio(row)


def _execucao(r: Row[Any]) -> ExecucaoOut:
    return ExecucaoOut(
        id=r.id,
        conjunto=r.dataset,
        status=r.status,
        iniciada_em=r.started_at,
        finalizada_em=r.finished_at,
        vistos=r.records_seen,
        novos=r.records_new,
        alterados=r.records_changed,
        inalterados=r.records_unchanged,
        erro=r.error,
    )


@router.get("/integracoes", response_model=list[IntegracaoOut], summary="Central de integrações")
def listar_integracoes(request: Request, info: Sessao) -> list[IntegracaoOut]:
    with session_tx(request, info) as conn:
        fontes = conn.execute(
            text(
                """
                SELECT s.id, s.code, s.name, s.publisher, s.docs_url, s.auth, s.status,
                       s.contract_verified_at, s.notes,
                       (SELECT max(finished_at) FROM ingestion.sync_runs r
                         WHERE r.source_id = s.id AND r.status = 'sucesso') AS ultimo_sucesso
                  FROM public_data.sources s ORDER BY s.name
                """
            )
        ).all()
        ultimas = {
            r.source_id: r
            for r in conn.execute(
                text(
                    """
                    SELECT DISTINCT ON (source_id) id, source_id, dataset, status, started_at,
                           finished_at, records_seen, records_new, records_changed,
                           records_unchanged, error
                      FROM ingestion.sync_runs ORDER BY source_id, started_at DESC
                    """
                )
            ).all()
        }
    return [
        IntegracaoOut(
            codigo=f.code,
            nome=f.name,
            orgao=f.publisher,
            documentacao=f.docs_url,
            autenticacao=f.auth,
            status=f.status,
            contrato_verificado_em=f.contract_verified_at,
            sincronizacao_disponivel=f.code in JOB_POR_FONTE and f.status == "ativo",
            ultima_sincronizacao_sucesso=f.ultimo_sucesso,
            ultima_execucao=_execucao(ultimas[f.id]) if f.id in ultimas else None,
            observacoes=f.notes,
        )
        for f in fontes
    ]


@router.get(
    "/integracoes/{codigo}/execucoes",
    response_model=list[ExecucaoOut],
    summary="Histórico de execuções",
)
def listar_execucoes(
    codigo: str,
    request: Request,
    info: Sessao,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> list[ExecucaoOut]:
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text(
                """
                SELECT r.id, r.dataset, r.status, r.started_at, r.finished_at, r.records_seen,
                       r.records_new, r.records_changed, r.records_unchanged, r.error
                  FROM ingestion.sync_runs r JOIN public_data.sources s ON s.id = r.source_id
                 WHERE s.code = :c ORDER BY r.started_at DESC LIMIT :lim
                """
            ),
            {"c": codigo, "lim": limit},
        ).all()
    return [_execucao(r) for r in rows]


@router.post(
    "/integracoes/{codigo}/sincronizar",
    response_model=SincronizacaoOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Solicitar sincronização (admin)",
)
def sincronizar(
    codigo: str, body: SincronizarIn, request: Request, info: AdminSessao
) -> SincronizacaoOut:
    job_type = JOB_POR_FONTE.get(codigo)
    with session_tx(request, info, platform_admin=True) as conn:
        fonte = conn.execute(
            text("SELECT id, status FROM public_data.sources WHERE code = :c"), {"c": codigo}
        ).first()
        if fonte is None:
            raise ApiError(404, "Fonte não encontrada.")
        if fonte.status != "ativo" or job_type is None:
            raise ApiError(
                409,
                "Sincronização indisponível: fonte sem contrato verificado ou desativada.",
                code="fonte_inativa",
            )
        payload: dict[str, object] = {"solicitado_por": str(info.user_id)}
        if body.ufs:
            payload["ufs"] = sorted(set(body.ufs))
        if codigo == pncp.SOURCE_CODE:
            if not (body.municipio_ibge and body.data_inicial and body.data_final):
                raise ApiError(422, "Informe município IBGE e período para sincronizar o PNCP.")
            if not 0 <= (body.data_final - body.data_inicial).days <= 31:
                raise ApiError(422, "O período do PNCP deve ter no máximo 31 dias.")
            payload.update(
                municipio_ibge=body.municipio_ibge,
                data_inicial=body.data_inicial.isoformat(),
                data_final=body.data_final.isoformat(),
            )
        if codigo == siconfi.SOURCE_CODE:
            if not (body.municipio_ibge and body.exercicio and body.periodo):
                raise ApiError(422, "Informe município IBGE, exercício e bimestre do RREO.")
            payload.update(
                municipio_ibge=body.municipio_ibge,
                exercicio=body.exercicio,
                periodo=body.periodo,
                anexo=body.anexo,
            )
        if codigo in (cgu_download.SOURCE_CODE, transferegov.SOURCE_CODE) and not body.ufs:
            raise ApiError(422, "Informe as UFs do recorte para o download de emendas da CGU.")
        if codigo == cgu.SOURCE_CODE:
            if body.ano is None:
                raise ApiError(422, "Informe o ano para sincronizar emendas.")
            payload["ano"] = body.ano
            if body.codigo_emenda:
                payload["codigo_emenda"] = body.codigo_emenda
        job_id = jobs.enqueue(conn, job_type, payload, dedupe_key=job_type, source_id=fonte.id)
        audit.record(
            conn,
            "integracao.sincronizacao_solicitada",
            actor=info.user_id,
            object_type="fonte",
            object_id=codigo,
            request_id=getattr(request.state, "request_id", None),
            metadata={"job_id": str(job_id) if job_id else None, "ufs": body.ufs},
        )
    if job_id is None:
        return SincronizacaoOut(
            job_id=None,
            enfileirado=False,
            mensagem="Já existe uma sincronização desta fonte em andamento.",
        )
    return SincronizacaoOut(
        job_id=job_id,
        enfileirado=True,
        mensagem="Sincronização enfileirada; acompanhe nas execuções.",
    )
