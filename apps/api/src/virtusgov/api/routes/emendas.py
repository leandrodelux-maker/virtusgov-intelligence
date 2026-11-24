"""Radar de emendas federais (dados consolidados da CGU no PostgreSQL).

Regras de apresentação (ESPECIFICACAO.md / DADOS.md):
- valores por FASE (empenho, liquidação, pagamento) nunca são somados entre si;
- pagamento federal ≠ crédito bancário conciliado ≠ saldo municipal — saldo NUNCA é inferido;
- ausência de valor é `null`, nunca zero; cada item traz proveniência.
"""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Path, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import Row, text

from virtusgov.api.context import SessionInfo, auth, session_tx
from virtusgov.api.errors import ApiError
from virtusgov.api.pagination import decode_cursor, encode_cursor
from virtusgov.documentos import PADRAO_CNPJ
from virtusgov.exports import csv_bytes
from virtusgov.ingestion.cgu import link_oficial

router = APIRouter(tags=["emendas"])
Sessao = Annotated[SessionInfo, Depends(auth())]

NOTA_SALDO = (
    "Saldo municipal e crédito bancário não são inferidos a partir de pagamentos federais; "
    "dependem de extrato bancário conciliado no dossiê da organização."
)


class ProvenienciaFinanceira(BaseModel):
    fonte: str | None
    coletado_em: datetime | None
    versao: int | None


class ValoresCgu(BaseModel):
    """Totais informados pela CGU para a emenda (todas as localidades/favorecidos)."""

    empenhado: Decimal | None
    liquidado: Decimal | None
    pago: Decimal | None
    restos_inscritos: Decimal | None
    restos_cancelados: Decimal | None
    restos_pagos: Decimal | None


class ValoresPorFase(BaseModel):
    """Soma de documentos distintos por fase (fases nunca somadas entre si)."""

    empenho: Decimal | None
    liquidacao: Decimal | None
    pagamento: Decimal | None
    documentos: int


class EmendaResumo(BaseModel):
    id: uuid.UUID
    ano: int
    codigo: str
    numero: str | None
    tipo: str | None
    autor: str | None
    localidade_do_gasto: str | None
    funcao: str | None
    subfuncao: str | None
    valores_cgu: ValoresCgu
    valores_do_favorecido: ValoresPorFase | None
    proveniencia: ProvenienciaFinanceira


class PaginaEmendas(BaseModel):
    items: list[EmendaResumo]
    next_cursor: str | None


class DocumentoFinanceiroOut(BaseModel):
    codigo: str
    codigo_resumido: str | None
    fase: str
    data: date | None
    valor: Decimal | None
    favorecido_codigo: str | None
    favorecido_nome: str | None
    acao: str | None
    processo: str | None
    orgao: str | None
    unidade_gestora: str | None
    detalhe_disponivel: bool
    link_oficial: str | None
    proveniencia: ProvenienciaFinanceira


class Saldo(BaseModel):
    saldo_municipal: Decimal | None = None
    credito_bancario_conciliado: Decimal | None = None
    observacao: str = NOTA_SALDO


class RepasseFavorecido(BaseModel):
    """Valor recebido por favorecido e mês (download oficial da CGU; só pessoa jurídica)."""

    ano_mes: int = Field(description="AAAAMM")
    favorecido_cnpj: str
    favorecido: str | None
    natureza_juridica: str | None
    uf: str | None
    municipio: str | None
    valor: Decimal | None
    proveniencia: ProvenienciaFinanceira


class EmendaDetalhe(EmendaResumo):
    documentos: list[DocumentoFinanceiroOut]
    valores_por_fase: ValoresPorFase
    repasses_por_favorecido: list[RepasseFavorecido] = Field(
        description="Até 500, mais recentes primeiro; valor recebido NÃO é saldo"
    )
    saldo: Saldo


def _prov(r: Row[Any]) -> ProvenienciaFinanceira:
    return ProvenienciaFinanceira(fonte=r.fonte, coletado_em=r.fetched_at, versao=r.version)


_EMENDA_SQL = """
    SELECT a.*, src.name AS fonte, sr.fetched_at, sr.version
      FROM public_data.amendments a
      LEFT JOIN public_data.source_records sr ON sr.id = a.source_record_id
      LEFT JOIN public_data.sources src ON src.id = sr.source_id
"""

# Soma por fase sobre documentos DISTINTOS (um documento pode estar ligado a várias emendas).
_FASES_SQL = """
    SELECT
        sum(d.amount) FILTER (WHERE d.phase = 'empenho')    AS empenho,
        sum(d.amount) FILTER (WHERE d.phase = 'liquidacao') AS liquidacao,
        sum(d.amount) FILTER (WHERE d.phase = 'pagamento')  AS pagamento,
        count(*) AS documentos
      FROM public_data.financial_documents d
     WHERE d.document_code IN (
           SELECT ad.document_code FROM public_data.amendment_documents ad
            WHERE ad.amendment_id = :a)
       AND (CAST(:cnpj AS text) IS NULL OR d.favored_code = :cnpj)
"""


def _fases(conn: Any, amendment_id: uuid.UUID, cnpj: str | None) -> ValoresPorFase:
    r = conn.execute(text(_FASES_SQL), {"a": amendment_id, "cnpj": cnpj}).one()
    return ValoresPorFase(
        empenho=r.empenho, liquidacao=r.liquidacao, pagamento=r.pagamento, documentos=r.documentos
    )


def _resumo(r: Row[Any], favorecido: ValoresPorFase | None) -> EmendaResumo:
    return EmendaResumo(
        id=r.id,
        ano=r.year,
        codigo=r.code,
        numero=r.number,
        tipo=r.type,
        autor=r.author_name or r.author,
        localidade_do_gasto=r.spending_locality,
        funcao=r.function_name,
        subfuncao=r.subfunction_name,
        valores_cgu=ValoresCgu(
            empenhado=r.committed_amount,
            liquidado=r.liquidated_amount,
            pago=r.paid_amount,
            restos_inscritos=r.rp_registered_amount,
            restos_cancelados=r.rp_cancelled_amount,
            restos_pagos=r.rp_paid_amount,
        ),
        valores_do_favorecido=favorecido,
        proveniencia=_prov(r),
    )


_FILTRO_SQL = """
     WHERE (CAST(:ano AS int) IS NULL OR a.year = :ano)
       AND (CAST(:autor AS text) IS NULL
            OR lower(coalesce(a.author_name, a.author)) LIKE '%' || lower(:autor) || '%')
       AND (CAST(:codigo AS text) IS NULL OR a.code = :codigo
            OR (length(:codigo) = 8 AND right(a.code, 8) = :codigo))
       AND (CAST(:cnpj AS text) IS NULL AND CAST(:uf AS text) IS NULL
            AND CAST(:mun AS text) IS NULL AND CAST(:acao AS text) IS NULL
            OR (CAST(:cnpj AS text) IS NOT NULL AND CAST(:mun AS text) IS NULL
                AND CAST(:acao AS text) IS NULL
                AND EXISTS (SELECT 1 FROM public_data.amendment_recipients ar
                             WHERE ar.amendment_id = a.id AND ar.favored_cnpj = :cnpj
                               AND (CAST(:uf AS text) IS NULL OR ar.uf = upper(:uf))))
            OR EXISTS (
               SELECT 1 FROM public_data.amendment_documents ad
                 JOIN public_data.financial_documents d ON d.document_code = ad.document_code
                 LEFT JOIN public_data.beneficiaries b ON b.cnpj = d.favored_code
                WHERE ad.amendment_id = a.id
                  AND (CAST(:cnpj AS text) IS NULL OR d.favored_code = :cnpj)
                  AND (CAST(:uf AS text) IS NULL OR d.favored_uf = upper(:uf))
                  AND (CAST(:mun AS text) IS NULL OR b.municipality_code = :mun)
                  AND (CAST(:acao AS text) IS NULL OR d.action = :acao)))
       AND (CAST(:t AS timestamptz) IS NULL OR (a.updated_at, a.id) < (:t, :i))
     ORDER BY a.updated_at DESC, a.id DESC
     LIMIT :lim
"""
EXPORT_MAX = 10_000


class FiltrosEmendas(BaseModel):
    ano: Annotated[int | None, Field(ge=1990, le=2100)] = None
    codigo: Annotated[
        str | None,
        Field(
            pattern=r"^[0-9]{8,20}$",
            description="Código completo (ex.: 202571100002) ou autor+número (71100002)",
        ),
    ] = None
    autor: Annotated[str | None, Field(min_length=2, max_length=120)] = None
    cnpj: Annotated[str | None, Field(pattern=PADRAO_CNPJ)] = None
    uf: Annotated[str | None, Field(pattern=r"^[A-Za-z]{2}$")] = None
    municipio_ibge: Annotated[str | None, Field(pattern=r"^[0-9]{7}$")] = None
    acao: Annotated[str | None, Field(pattern=r"^[0-9A-Z]{4}$")] = None


def _buscar(
    conn: Any, f: FiltrosEmendas, after: tuple[datetime, uuid.UUID] | None, lim: int
) -> list[Row[Any]]:
    return list(
        conn.execute(
            text(_EMENDA_SQL + _FILTRO_SQL),
            {
                "ano": f.ano,
                "codigo": f.codigo,
                "autor": f.autor,
                "cnpj": f.cnpj,
                "uf": f.uf,
                "mun": f.municipio_ibge,
                "acao": f.acao,
                "t": after[0] if after else None,
                "i": after[1] if after else None,
                "lim": lim,
            },
        ).all()
    )


@router.get("/emendas", response_model=PaginaEmendas, summary="Radar de emendas")
def listar_emendas(
    request: Request,
    info: Sessao,
    filtros: Annotated[FiltrosEmendas, Query()],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: str | None = None,
) -> PaginaEmendas:
    after = decode_cursor(cursor)
    with session_tx(request, info) as conn:
        rows = _buscar(conn, filtros, after, limit + 1)
        items = [
            _resumo(r, _fases(conn, r.id, filtros.cnpj) if filtros.cnpj else None)
            for r in rows[:limit]
        ]
    next_cursor = (
        encode_cursor(rows[limit - 1].updated_at, rows[limit - 1].id) if len(rows) > limit else None
    )
    return PaginaEmendas(items=items, next_cursor=next_cursor)


@router.get(
    "/emendas/exportar",
    summary="Exportar radar em CSV (pt-BR, protegido contra fórmulas)",
    response_class=Response,
    responses={200: {"content": {"text/csv": {}}}},
)
def exportar_emendas(
    request: Request, info: Sessao, filtros: Annotated[FiltrosEmendas, Query()]
) -> Response:
    with session_tx(request, info) as conn:
        rows = _buscar(conn, filtros, None, EXPORT_MAX + 1)
        if len(rows) > EXPORT_MAX:
            raise ApiError(
                422, f"A exportação está limitada a {EXPORT_MAX} emendas; refine os filtros."
            )
        linhas = []
        for r in rows:
            fases = _fases(conn, r.id, filtros.cnpj)
            linhas.append(
                [
                    r.year,
                    r.code,
                    r.number,
                    r.author_name or r.author,
                    r.type,
                    r.spending_locality,
                    r.function_name,
                    r.committed_amount,
                    r.liquidated_amount,
                    r.paid_amount,
                    fases.empenho,
                    fases.liquidacao,
                    fases.pagamento,
                    r.fonte,
                    r.fetched_at,
                ]
            )
    cabecalho = [
        "Ano",
        "Código da emenda",
        "Número",
        "Autor",
        "Tipo",
        "Localidade do gasto",
        "Função",
        "Empenhado (CGU)",
        "Liquidado (CGU)",
        "Pago (CGU)",
        "Empenhos vinculados" + (" ao CNPJ" if filtros.cnpj else ""),
        "Liquidações vinculadas" + (" ao CNPJ" if filtros.cnpj else ""),
        "Pagamentos vinculados" + (" ao CNPJ" if filtros.cnpj else ""),
        "Fonte",
        "Coletado em (UTC)",
    ]
    return Response(
        content=csv_bytes(cabecalho, linhas),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="radar-emendas.csv"',
            "Cache-Control": "no-store",
        },
    )


def _documento(r: Row[Any]) -> DocumentoFinanceiroOut:
    fase = r.phase or r.link_phase
    return DocumentoFinanceiroOut(
        codigo=r.document_code,
        codigo_resumido=r.short_code,
        fase=fase,
        data=r.issue_date,
        valor=r.amount,
        favorecido_codigo=r.favored_code,
        favorecido_nome=r.favored_name,
        acao=r.action,
        processo=r.process_number,
        orgao=r.organ_name,
        unidade_gestora=r.ug_name,
        detalhe_disponivel=r.detalhe,
        link_oficial=link_oficial(fase, r.document_code),
        proveniencia=_prov(r),
    )


@router.get("/emendas/{emenda_id}", response_model=EmendaDetalhe, summary="Detalhe da emenda")
def detalhar_emenda(emenda_id: uuid.UUID, request: Request, info: Sessao) -> EmendaDetalhe:
    with session_tx(request, info) as conn:
        r = conn.execute(text(_EMENDA_SQL + " WHERE a.id = :id"), {"id": emenda_id}).first()
        if r is None:
            raise ApiError(404, "Emenda não encontrada na base consolidada.")
        docs = conn.execute(
            text(
                """
                SELECT ad.document_code, ad.phase AS link_phase,
                       coalesce(d.issue_date, ad.issue_date) AS issue_date,
                       d.short_code, d.phase, d.amount, d.favored_code, d.favored_name, d.action,
                       d.process_number, d.organ_name, d.ug_name, d.document_code IS NOT NULL
                       AS detalhe, src.name AS fonte, sr.fetched_at, sr.version
                  FROM public_data.amendment_documents ad
                  LEFT JOIN public_data.financial_documents d ON d.document_code = ad.document_code
                  LEFT JOIN public_data.source_records sr
                         ON sr.id = coalesce(d.source_record_id, ad.source_record_id)
                  LEFT JOIN public_data.sources src ON src.id = sr.source_id
                 WHERE ad.amendment_id = :a
                 ORDER BY coalesce(d.issue_date, ad.issue_date) NULLS LAST, ad.document_code
                """
            ),
            {"a": emenda_id},
        ).all()
        fases = _fases(conn, emenda_id, None)
        repasses = conn.execute(
            text(
                """
                SELECT ar.*, src.name AS fonte, sr.fetched_at, sr.version
                  FROM public_data.amendment_recipients ar
                  LEFT JOIN public_data.source_records sr ON sr.id = ar.source_record_id
                  LEFT JOIN public_data.sources src ON src.id = sr.source_id
                 WHERE ar.amendment_id = :a
                 ORDER BY ar.year_month DESC, ar.amount DESC NULLS LAST, ar.favored_cnpj
                 LIMIT 500
                """
            ),
            {"a": emenda_id},
        ).all()
    resumo = _resumo(r, None)
    return EmendaDetalhe(
        **resumo.model_dump(),
        documentos=[_documento(d) for d in docs if (d.phase or d.link_phase)],
        valores_por_fase=fases,
        repasses_por_favorecido=[
            RepasseFavorecido(
                ano_mes=x.year_month,
                favorecido_cnpj=x.favored_cnpj,
                favorecido=x.favored_name,
                natureza_juridica=x.legal_nature,
                uf=x.uf,
                municipio=x.municipality_name,
                valor=x.amount,
                proveniencia=_prov(x),
            )
            for x in repasses
        ],
        saldo=Saldo(),
    )


@router.get(
    "/documentos-financeiros/{codigo}",
    response_model=DocumentoFinanceiroOut,
    summary="Documento financeiro (empenho, liquidação ou pagamento)",
)
def obter_documento(
    codigo: Annotated[str, Path(pattern=r"^[0-9A-Za-z]{10,40}$")], request: Request, info: Sessao
) -> DocumentoFinanceiroOut:
    with session_tx(request, info) as conn:
        r = conn.execute(
            text(
                """
                SELECT d.*, d.phase AS link_phase, true AS detalhe, src.name AS fonte,
                       sr.fetched_at, sr.version
                  FROM public_data.financial_documents d
                  LEFT JOIN public_data.source_records sr ON sr.id = d.source_record_id
                  LEFT JOIN public_data.sources src ON src.id = sr.source_id
                 WHERE d.document_code = upper(:c)
                """
            ),
            {"c": codigo},
        ).first()
    if r is None:
        raise ApiError(404, "Documento não encontrado na base consolidada.")
    return _documento(r)
