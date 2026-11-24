"""Fornecedores: comprovante de consulta de sanções (CEIS, CNEP, CEPIM) por CNPJ.

Ausência de registros NÃO equivale a certidão negativa; vínculo somente por CNPJ (nunca por nome).
"""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Request, Response, status
from pydantic import BaseModel
from sqlalchemy import text

from virtusgov import audit
from virtusgov.api.context import SessionInfo, auth, session_tx
from virtusgov.api.errors import ApiError
from virtusgov.documentos import normalizar_cnpj
from virtusgov.exports import csv_bytes
from virtusgov.ingestion import cgu_sancoes
from virtusgov.ingestion.cgu import SOURCE_CODE
from virtusgov.queue import jobs

router = APIRouter(prefix="/fornecedores", tags=["fornecedores e sanções"])
Sessao = Annotated[SessionInfo, Depends(auth())]
FUSO = ZoneInfo("America/Sao_Paulo")
RESSALVAS = [
    "Ausência de registros NÃO equivale a certidão negativa nem a declaração de idoneidade.",
    "Cobertura limitada aos cadastros CEIS, CNEP e CEPIM publicados pela CGU na data da consulta.",
    "Vínculo exclusivamente pelo CNPJ consultado; registros de homônimos não são considerados.",
    "Conferência humana obrigatória na fonte oficial antes de qualquer decisão administrativa.",
]


class SancaoOut(BaseModel):
    cadastro: str
    tipo: str | None
    situacao: str
    inicio: date | None
    fim: date | None
    orgao_sancionador: str | None
    uf_orgao: str | None
    fundamentacao: str | None
    processo: str | None
    valor_multa: Decimal | None
    motivo: str | None
    link_publicacao: str | None


class Consulta(BaseModel):
    status: str
    iniciada_em: datetime
    concluida_em: datetime | None
    erro: str | None


class Comprovante(BaseModel):
    cnpj: str
    nome_registrado: str | None
    consulta: Consulta | None
    cadastros_consultados: list[str]
    sancoes: list[SancaoOut]
    resultado: str
    ressalvas: list[str]
    fonte: str


def _cnpj(valor: str) -> str:
    try:
        return normalizar_cnpj(valor)
    except ValueError as exc:
        raise ApiError(
            422, "CNPJ inválido (formato ou dígito verificador).", code="cnpj_invalido"
        ) from exc


def _comprovante(request: Request, info: SessionInfo, cnpj: str) -> Comprovante:
    hoje = datetime.now(FUSO).date()
    with session_tx(request, info) as conn:
        run = conn.execute(
            text(
                """
            SELECT r.status, r.started_at, r.finished_at, r.error FROM ingestion.sync_runs r
              JOIN public_data.sources s ON s.id = r.source_id
             WHERE s.code = :src AND r.dataset = 'sancoes' AND r.scope = :c
             ORDER BY r.started_at DESC LIMIT 1
            """
            ),
            {"src": SOURCE_CODE, "c": cnpj},
        ).first()
        rows = conn.execute(
            text(
                "SELECT * FROM public_data.sanctions WHERE subject_document = :c "
                "ORDER BY start_date DESC NULLS LAST, registry"
            ),
            {"c": cnpj},
        ).all()
        nome = conn.execute(
            text("SELECT name FROM public_data.beneficiaries WHERE cnpj = :c"), {"c": cnpj}
        ).scalar()

    def situacao(r: Any) -> str:
        if r.end_date is None:
            return "sem data de término informada"
        return "vigente" if r.end_date >= hoje else "encerrada"

    sancoes = [
        SancaoOut(
            cadastro=r.registry,
            tipo=r.sanction_type,
            situacao=situacao(r),
            inicio=r.start_date,
            fim=r.end_date,
            orgao_sancionador=r.sanctioning_body,
            uf_orgao=r.body_uf,
            fundamentacao=r.legal_basis,
            processo=r.process_number,
            valor_multa=r.fine_amount,
            motivo=r.reason,
            link_publicacao=r.publication_link,
        )
        for r in rows
    ]
    if run is None:
        resultado = "Nenhuma consulta realizada para este CNPJ; não há informação a declarar."
    elif run.status != "sucesso":
        resultado = "A última consulta não foi concluída; resultado indisponível."
    elif sancoes:
        resultado = f"{len(sancoes)} registro(s) encontrado(s) nos cadastros consultados."
    else:
        resultado = (
            "Nenhum registro encontrado nos cadastros consultados na data da consulta "
            "(não equivale a certidão negativa)."
        )
    return Comprovante(
        cnpj=cnpj,
        nome_registrado=nome,
        consulta=Consulta(
            status=run.status,
            iniciada_em=run.started_at,
            concluida_em=run.finished_at,
            erro=run.error,
        )
        if run
        else None,
        cadastros_consultados=list(cgu_sancoes.CADASTROS) if run else [],
        sancoes=sancoes,
        resultado=resultado,
        ressalvas=RESSALVAS,
        fonte="CGU — API do Portal da Transparência (CEIS, CNEP, CEPIM)",
    )


@router.get("/{cnpj}/sancoes", response_model=Comprovante, summary="Comprovante de consulta")
def comprovante(cnpj: str, request: Request, info: Sessao) -> Comprovante:
    return _comprovante(request, info, _cnpj(cnpj))


@router.get("/{cnpj}/sancoes.csv", response_class=Response, summary="Comprovante (CSV)")
def comprovante_csv(cnpj: str, request: Request, info: Sessao) -> Response:
    c = _comprovante(request, info, _cnpj(cnpj))
    linhas: list[list[Any]] = [
        ["CNPJ", c.cnpj, "", "", "", ""],
        ["Resultado", c.resultado, "", "", "", ""],
        [
            "Consulta",
            c.consulta.status if c.consulta else "não realizada",
            c.consulta.concluida_em if c.consulta else None,
            "",
            "",
            "",
        ],
        *[["Ressalva", r, "", "", "", ""] for r in c.ressalvas],
        *[["Sanção", s.cadastro, s.tipo, s.situacao, s.inicio, s.fim] for s in c.sancoes],
    ]
    return Response(
        content=csv_bytes(["Seção", "Item", "Detalhe", "Situação", "Início", "Fim"], linhas),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="comprovante-sancoes.csv"',
            "Cache-Control": "no-store",
        },
    )


class Enfileirado(BaseModel):
    enfileirado: bool
    mensagem: str


@router.post(
    "/{cnpj}/sancoes/consultar",
    response_model=Enfileirado,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Solicitar nova consulta de sanções",
)
def consultar(cnpj: str, request: Request, info: Sessao) -> Enfileirado:
    cnpj = _cnpj(cnpj)
    with session_tx(request, info) as conn:
        fonte = conn.execute(
            text("SELECT id, status FROM public_data.sources WHERE code = :c"), {"c": SOURCE_CODE}
        ).one()
        if fonte.status != "ativo":
            raise ApiError(
                409,
                "Consulta indisponível: integração com a CGU não verificada (sem chave de API).",
                code="fonte_inativa",
            )
        job_id = jobs.enqueue(
            conn,
            cgu_sancoes.JOB_TYPE,
            {"cnpj": cnpj, "solicitado_por": str(info.user_id)},
            dedupe_key=f"{cgu_sancoes.JOB_TYPE}:{cnpj}",
            source_id=fonte.id,
        )
        audit.record(
            conn,
            "fornecedor.sancoes_solicitadas",
            actor=info.user_id,
            organization=info.organization_id,
            object_type="cnpj",
            object_id=cnpj,
            request_id=getattr(request.state, "request_id", None),
        )
    return Enfileirado(
        enfileirado=job_id is not None,
        mensagem="Consulta enfileirada." if job_id else "Consulta já em andamento.",
    )
