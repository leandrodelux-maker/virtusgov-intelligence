"""Inteligência fiscal (SICONFI): observações com unidade explícita, per capita e cobertura.

Fórmula per capita: valor (BRL) ÷ população informada pelo SICONFI para o MESMO exercício.
Percentuais não têm per capita; população ausente → per capita nulo com motivo.
"""

from datetime import datetime
from decimal import ROUND_HALF_EVEN, Decimal
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel
from sqlalchemy import text

from virtusgov.api.context import SessionInfo, auth, session_tx

router = APIRouter(prefix="/fiscal", tags=["inteligência fiscal"])
Sessao = Annotated[SessionInfo, Depends(auth())]
FORMULA = (
    "Per capita = valor em R$ ÷ população informada pelo SICONFI para o mesmo exercício "
    "(arredondamento bancário, 2 casas). Percentuais não admitem per capita."
)


class Observacao(BaseModel):
    exercicio: int
    periodo: int
    anexo: str
    coluna: str
    conta_codigo: str
    conta: str | None
    unidade: str
    valor: Decimal | None
    populacao: int | None
    per_capita: Decimal | None
    motivo_sem_per_capita: str | None


class Entrega(BaseModel):
    entregavel: str
    periodo: int
    instituicao: str
    status: str | None
    data_status: datetime | None


class Resposta(BaseModel):
    municipio_ibge: str
    formula: str
    fonte: str
    coletado_em: datetime | None
    observacoes: list[Observacao]
    entregas: list[Entrega]


def _per_capita(r: Any) -> tuple[Decimal | None, str | None]:
    if r.unit != "BRL":
        return None, "unidade percentual"
    if r.value is None:
        return None, "valor não informado"
    if not r.population:
        return None, "população do exercício não informada"
    return (r.value / Decimal(r.population)).quantize(Decimal("0.01"), ROUND_HALF_EVEN), None


def _obs(r: Any) -> Observacao:
    pc, motivo = _per_capita(r)
    return Observacao(
        exercicio=r.exercise,
        periodo=r.period,
        anexo=r.annex,
        coluna=r.column_name,
        conta_codigo=r.account_code,
        conta=r.account_name,
        unidade=r.unit,
        valor=r.value,
        populacao=r.population,
        per_capita=pc,
        motivo_sem_per_capita=motivo,
    )


@router.get("/rreo", response_model=Resposta, summary="RREO do município (SICONFI)")
def rreo(
    request: Request,
    info: Sessao,
    municipio_ibge: Annotated[str, Query(pattern=r"^[0-9]{7}$")],
    exercicio: Annotated[int, Query(ge=2000, le=2100)],
    periodo: Annotated[int | None, Query(ge=1, le=6)] = None,
    anexo: Annotated[str | None, Query(max_length=60)] = None,
    conta: Annotated[str | None, Query(max_length=120)] = None,
) -> Resposta:
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text(
                """
            SELECT o.*, sr.fetched_at FROM public_data.fiscal_observations o
              LEFT JOIN public_data.source_records sr ON sr.id = o.source_record_id
             WHERE o.dataset = 'rreo' AND o.municipality_code = :m AND o.exercise = :ex
               AND (CAST(:p AS int) IS NULL OR o.period = :p)
               AND (CAST(:a AS text) IS NULL OR o.annex = :a)
               AND (CAST(:c AS text) IS NULL OR o.account_code = :c)
             ORDER BY o.period, o.annex, o.account_code, o.column_name
             LIMIT 5000
            """
            ),
            {"m": municipio_ibge, "ex": exercicio, "p": periodo, "a": anexo, "c": conta},
        ).all()
        entregas = conn.execute(
            text(
                "SELECT * FROM public_data.fiscal_deliveries WHERE municipality_code = :m "
                "AND exercise = :ex ORDER BY deliverable, period, institution"
            ),
            {"m": municipio_ibge, "ex": exercicio},
        ).all()
    return Resposta(
        municipio_ibge=municipio_ibge,
        formula=FORMULA,
        fonte="SICONFI — Tesouro Nacional",
        coletado_em=max((r.fetched_at for r in rows if r.fetched_at), default=None),
        observacoes=[_obs(r) for r in rows],
        entregas=[
            Entrega(
                entregavel=e.deliverable,
                periodo=e.period,
                instituicao=e.institution,
                status=e.status,
                data_status=e.status_at,
            )
            for e in entregas
        ],
    )


@router.get("/serie", response_model=list[Observacao], summary="Série comparável de uma conta")
def serie(
    request: Request,
    info: Sessao,
    municipio_ibge: Annotated[str, Query(pattern=r"^[0-9]{7}$")],
    anexo: Annotated[str, Query(max_length=60)],
    conta: Annotated[str, Query(max_length=120)],
    coluna: Annotated[str, Query(max_length=120)],
) -> list[Observacao]:
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text(
                """
            SELECT * FROM public_data.fiscal_observations
             WHERE dataset = 'rreo' AND municipality_code = :m AND annex = :a
               AND account_code = :c AND column_name = :col
             ORDER BY exercise, period
            """
            ),
            {"m": municipio_ibge, "a": anexo, "c": conta, "col": coluna},
        ).all()
    return [_obs(r) for r in rows]
