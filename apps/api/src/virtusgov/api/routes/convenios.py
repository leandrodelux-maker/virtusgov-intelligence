"""Transferências voluntárias e convênios (base consolidada; fonte e coleta visíveis).

Valor liberado pela União ≠ execução local: a execução é registrada nos dossiês. Registros de
fontes diferentes não são fundidos (identidade por fonte + id externo).
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel
from sqlalchemy import Row, text

from virtusgov.api.context import SessionInfo, auth, session_tx
from virtusgov.api.errors import ApiError
from virtusgov.documentos import PADRAO_CNPJ

router = APIRouter(prefix="/convenios", tags=["convênios"])
Sessao = Annotated[SessionInfo, Depends(auth())]
FUSO = ZoneInfo("America/Sao_Paulo")
NOTA = (
    "Valor liberado refere-se a repasses da União registrados pela fonte; a execução "
    "local é acompanhada no dossiê da organização."
)


class Marco(BaseModel):
    evento: str
    data: date


class ConvenioOut(BaseModel):
    id: uuid.UUID
    fonte: str
    id_externo: str
    numero: str | None
    objeto: str | None
    situacao: str | None
    tipo_instrumento: str | None
    convenente_documento: str | None
    convenente_nome: str | None
    municipio_ibge: str | None
    uf: str | None
    orgao: str | None
    vigencia_inicio: date | None
    vigencia_fim: date | None
    dias_para_fim_vigencia: int | None
    datas_inconsistentes: bool
    valor_total: Decimal | None
    valor_liberado: Decimal | None
    valor_contrapartida: Decimal | None
    coletado_em: datetime | None


class ConvenioDetalhe(ConvenioOut):
    processo: str | None
    unidade_gestora: str | None
    funcao: str | None
    subfuncao: str | None
    ultima_liberacao_valor: Decimal | None
    marcos: list[Marco]
    observacao: str = NOTA


def _hoje() -> date:
    return datetime.now(FUSO).date()


def _out(r: Row[Any]) -> dict[str, Any]:
    fim = r.validity_end
    return {
        "id": r.id,
        "fonte": r.fonte,
        "id_externo": r.external_id,
        "numero": r.number,
        "objeto": r.object,
        "situacao": r.situation,
        "tipo_instrumento": r.instrument_type,
        "convenente_documento": r.grantee_document,
        "convenente_nome": r.grantee_name,
        "municipio_ibge": r.municipality_code,
        "uf": r.state_acronym,
        "orgao": r.organ_name,
        "vigencia_inicio": r.validity_start,
        "vigencia_fim": fim,
        "dias_para_fim_vigencia": (fim - _hoje()).days if fim else None,
        "datas_inconsistentes": bool(fim and r.validity_start and fim < r.validity_start),
        "valor_total": r.total_amount,
        "valor_liberado": r.released_amount,
        "valor_contrapartida": r.counterpart_amount,
        "coletado_em": r.fetched_at,
    }


_SQL = """
    SELECT a.*, s.name AS fonte, sr.fetched_at
      FROM public_data.agreements a
      JOIN public_data.sources s ON s.id = a.source_id
      LEFT JOIN public_data.source_records sr ON sr.id = a.source_record_id
"""


@router.get("", response_model=list[ConvenioOut], summary="Convênios e instrumentos")
def listar(
    request: Request,
    info: Sessao,
    municipio_ibge: Annotated[str | None, Query(pattern=r"^[0-9]{7}$")] = None,
    cnpj: Annotated[str | None, Query(pattern=PADRAO_CNPJ)] = None,
    situacao: Annotated[str | None, Query(max_length=80)] = None,
    vigentes: bool = False,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[ConvenioOut]:
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text(
                _SQL
                + """
                 WHERE (CAST(:mun AS text) IS NULL OR a.municipality_code = :mun)
                   AND (CAST(:cnpj AS text) IS NULL OR a.grantee_document = :cnpj)
                   AND (CAST(:sit AS text) IS NULL OR a.situation = :sit)
                   AND (NOT :vig OR (a.validity_end >= :hoje AND a.conclusion_date IS NULL))
                 ORDER BY a.validity_end DESC NULLS LAST, a.id
                 LIMIT :lim
                """
            ),
            {
                "mun": municipio_ibge,
                "cnpj": cnpj,
                "sit": situacao,
                "vig": vigentes,
                "hoje": _hoje(),
                "lim": limit,
            },
        ).all()
    return [ConvenioOut(**_out(r)) for r in rows]


@router.get("/{convenio_id}", response_model=ConvenioDetalhe, summary="Detalhe do convênio")
def detalhar(convenio_id: uuid.UUID, request: Request, info: Sessao) -> ConvenioDetalhe:
    with session_tx(request, info) as conn:
        r = conn.execute(text(_SQL + " WHERE a.id = :id"), {"id": convenio_id}).first()
    if r is None:
        raise ApiError(404, "Convênio não encontrado na base consolidada.")
    candidatos = [
        ("Publicação", r.publication_date),
        ("Início da vigência", r.validity_start),
        ("Última liberação", r.last_release_date),
        ("Fim da vigência", r.validity_end),
        ("Conclusão", r.conclusion_date),
    ]
    marcos = sorted((Marco(evento=e, data=d) for e, d in candidatos if d), key=lambda m: m.data)
    return ConvenioDetalhe(
        **_out(r),
        processo=r.process_number,
        unidade_gestora=r.ug_name,
        funcao=r.function_name,
        subfuncao=r.subfunction_name,
        ultima_liberacao_valor=r.last_release_amount,
        marcos=marcos,
    )
