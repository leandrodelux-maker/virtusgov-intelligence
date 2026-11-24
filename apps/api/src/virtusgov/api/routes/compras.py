"""Compras públicas (PNCP) e banco de preços — subsídio, não pesquisa definitiva."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import Connection, text

from virtusgov import precos
from virtusgov.api.context import SessionInfo, auth, session_tx
from virtusgov.api.errors import ApiError
from virtusgov.exports import csv_bytes
from virtusgov.ingestion.pncp import normalizar_texto, normalizar_unidade

router = APIRouter(tags=["compras e preços"])
Sessao = Annotated[SessionInfo, Depends(auth())]
LIMITE_AMOSTRA = 2000
RESSALVAS = [
    "Subsídio para pesquisa de preços: não substitui a pesquisa formal exigida pela legislação "
    "e pelas normas do órgão.",
    "Valores unitários ESTIMADOS informados no PNCP; não são preços contratados nem homologados.",
    "Itens com orçamento sigiloso ou sem valor informado não compõem a amostra.",
    "Unidades diferentes nunca são misturadas: cada unidade forma um grupo próprio.",
]
METODOLOGIA = (
    "Amostra: itens do PNCP cuja descrição normalizada contém todos os termos pesquisados, "
    "no recorte de UF/município/período/modalidade informado. Quartis por interpolação linear; "
    "outliers fora de [Q1 - 1,5·IQR, Q3 + 1,5·IQR] excluídos (somente com 4+ valores). "
    "Amostras com menos de 3 valores são insuficientes."
)


class Filtros(BaseModel):
    termo: Annotated[str, Field(min_length=3, max_length=120)]
    unidade: Annotated[str | None, Field(max_length=30)] = None
    uf: Annotated[str | None, Field(pattern=r"^[A-Za-z]{2}$")] = None
    municipio_ibge: Annotated[str | None, Field(pattern=r"^[0-9]{7}$")] = None
    desde: date | None = None
    ate: date | None = None
    modalidade: Annotated[int | None, Field(ge=1, le=999)] = None


class ItemAmostra(BaseModel):
    numero_controle_pncp: str
    item: int
    descricao: str
    unidade_original: str | None
    quantidade: Decimal | None
    valor_unitario: Decimal
    orgao: str | None
    municipio_ibge: str | None
    uf: str | None
    modalidade: str | None
    publicado_em: datetime | None
    outlier: str | None


class Estatisticas(BaseModel):
    n: int
    minimo: Decimal
    maximo: Decimal
    media: Decimal
    mediana: Decimal
    q1: Decimal
    q3: Decimal


class Grupo(BaseModel):
    unidade: str | None
    total: int
    mantidos: int
    suficiente: bool
    estatisticas: Estatisticas | None
    alertas: list[str]
    amostra: list[ItemAmostra]


class Pesquisa(BaseModel):
    parametros: dict[str, Any]
    metodologia: str
    ressalvas: list[str]
    dados_ate: datetime | None
    grupos: list[Grupo]


def _pesquisar(conn: Connection, f: Filtros) -> Pesquisa:
    termos = normalizar_texto(f.termo).split()
    if not termos:
        raise ApiError(422, "Informe termos de busca com letras ou números.")
    padroes = [f"%{t}%" for t in termos]
    rows = conn.execute(
        text(
            """
            SELECT i.control_number, i.item_number, i.description, i.unit, i.unit_normalized,
                   i.quantity, i.unit_price, n.organ_name, n.municipality_code,
                   n.state_acronym, m.name AS modalidade, n.published_at, i.updated_at
              FROM public_data.procurement_items i
              JOIN public_data.procurement_notices n ON n.control_number = i.control_number
              LEFT JOIN public_data.procurement_modalities m ON m.id = n.modality_id
             WHERE i.unit_price IS NOT NULL AND NOT i.confidential
               AND i.description_normalized LIKE ALL (CAST(:padroes AS text[]))
               AND (CAST(:un AS text) IS NULL OR i.unit_normalized = :un)
               AND (CAST(:uf AS text) IS NULL OR n.state_acronym = upper(:uf))
               AND (CAST(:mun AS text) IS NULL OR n.municipality_code = :mun)
               AND (CAST(:desde AS date) IS NULL OR n.published_at >= :desde)
               AND (CAST(:ate AS date) IS NULL OR n.published_at < CAST(:ate AS date) + 1)
               AND (CAST(:mod AS int) IS NULL OR n.modality_id = :mod)
             ORDER BY i.unit_normalized NULLS LAST, i.control_number, i.item_number
             LIMIT :lim
            """
        ),
        {
            "padroes": padroes,
            "un": normalizar_unidade(f.unidade),
            "uf": f.uf,
            "mun": f.municipio_ibge,
            "desde": f.desde,
            "ate": f.ate,
            "mod": f.modalidade,
            "lim": LIMITE_AMOSTRA + 1,
        },
    ).all()
    if len(rows) > LIMITE_AMOSTRA:
        raise ApiError(422, "Amostra muito grande; refine o termo ou o recorte.")
    grupos: dict[str | None, list[Any]] = {}
    for r in rows:
        grupos.setdefault(r.unit_normalized, []).append(r)
    saida: list[Grupo] = []
    for unidade, itens in grupos.items():
        analise = precos.analisar([r.unit_price for r in itens])
        excluidos: dict[Decimal, str] = {o.valor: o.motivo for o in analise.outliers}
        e = analise.estatisticas
        saida.append(
            Grupo(
                unidade=unidade,
                total=analise.total,
                mantidos=analise.mantidos,
                suficiente=analise.suficiente,
                alertas=analise.alertas,
                estatisticas=Estatisticas(
                    n=e.n,
                    minimo=e.minimo,
                    maximo=e.maximo,
                    media=e.media,
                    mediana=e.mediana,
                    q1=e.q1,
                    q3=e.q3,
                )
                if e
                else None,
                amostra=[
                    ItemAmostra(
                        numero_controle_pncp=r.control_number,
                        item=r.item_number,
                        descricao=r.description,
                        unidade_original=r.unit,
                        quantidade=r.quantity,
                        valor_unitario=r.unit_price,
                        orgao=r.organ_name,
                        municipio_ibge=r.municipality_code,
                        uf=r.state_acronym,
                        modalidade=r.modalidade,
                        publicado_em=r.published_at,
                        outlier=excluidos.get(r.unit_price),
                    )
                    for r in itens
                ],
            )
        )
    saida.sort(key=lambda g: (-g.total, g.unidade or ""))
    return Pesquisa(
        parametros=f.model_dump(mode="json", exclude_none=True),
        metodologia=METODOLOGIA,
        ressalvas=RESSALVAS,
        dados_ate=max((r.updated_at for r in rows), default=None),
        grupos=saida,
    )


@router.get("/precos/pesquisa", response_model=Pesquisa, summary="Pesquisa de preços (subsídio)")
def pesquisar(request: Request, info: Sessao, filtros: Annotated[Filtros, Query()]) -> Pesquisa:
    with session_tx(request, info) as conn:
        return _pesquisar(conn, filtros)


@router.get(
    "/precos/pesquisa.csv",
    response_class=Response,
    summary="Exportar pesquisa de preços (CSV reproduzível)",
)
def exportar(request: Request, info: Sessao, filtros: Annotated[Filtros, Query()]) -> Response:
    with session_tx(request, info) as conn:
        p = _pesquisar(conn, filtros)
    linhas: list[list[Any]] = [["Parâmetro", k, v, "", "", "", ""] for k, v in p.parametros.items()]
    linhas.append(["Metodologia", p.metodologia, "", "", "", "", ""])
    linhas += [["Ressalva", r, "", "", "", "", ""] for r in p.ressalvas]
    linhas.append(["Dados até (UTC)", p.dados_ate, "", "", "", "", ""])
    for g in p.grupos:
        e = g.estatisticas
        linhas.append(
            [
                "Grupo (unidade)",
                g.unidade or "não informada",
                f"{g.mantidos}/{g.total}",
                e.mediana if e else None,
                e.minimo if e else None,
                e.maximo if e else None,
                "; ".join(g.alertas),
            ]
        )
        linhas += [
            [
                "Item",
                a.numero_controle_pncp,
                a.item,
                a.descricao,
                a.valor_unitario,
                a.unidade_original,
                a.outlier or "mantido",
            ]
            for a in g.amostra
        ]
    return Response(
        content=csv_bytes(
            [
                "Seção",
                "Campo/Controle",
                "Valor/Item",
                "Descrição/Mediana",
                "Valor unitário/Mínimo",
                "Unidade/Máximo",
                "Situação",
            ],
            linhas,
        ),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="pesquisa-precos.csv"',
            "Cache-Control": "no-store",
        },
    )


class ContratacaoOut(BaseModel):
    numero_controle_pncp: str
    ano: int
    numero: str | None
    orgao: str | None
    municipio_ibge: str | None
    uf: str | None
    modalidade: str | None
    situacao: str | None
    objeto: str | None
    valor_estimado: Decimal | None
    valor_homologado: Decimal | None
    publicado_em: datetime | None
    itens: int


@router.get("/contratacoes", response_model=list[ContratacaoOut], summary="Contratações (PNCP)")
def contratacoes(
    request: Request,
    info: Sessao,
    municipio_ibge: Annotated[str | None, Query(pattern=r"^[0-9]{7}$")] = None,
    uf: Annotated[str | None, Query(pattern=r"^[A-Za-z]{2}$")] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[ContratacaoOut]:
    with session_tx(request, info) as conn:
        rows = conn.execute(
            text(
                """
            SELECT n.*, m.name AS modalidade,
                   (SELECT count(*) FROM public_data.procurement_items i
                     WHERE i.control_number = n.control_number) AS itens
              FROM public_data.procurement_notices n
              LEFT JOIN public_data.procurement_modalities m ON m.id = n.modality_id
             WHERE (CAST(:mun AS text) IS NULL OR n.municipality_code = :mun)
               AND (CAST(:uf AS text) IS NULL OR n.state_acronym = upper(:uf))
             ORDER BY n.published_at DESC NULLS LAST, n.control_number LIMIT :lim
            """
            ),
            {"mun": municipio_ibge, "uf": uf, "lim": limit},
        ).all()
    return [
        ContratacaoOut(
            numero_controle_pncp=r.control_number,
            ano=r.year,
            numero=r.number,
            orgao=r.organ_name,
            municipio_ibge=r.municipality_code,
            uf=r.state_acronym,
            modalidade=r.modalidade,
            situacao=r.situation,
            objeto=r.object,
            valor_estimado=r.estimated_total,
            valor_homologado=r.homologated_total,
            publicado_em=r.published_at,
            itens=r.itens,
        )
        for r in rows
    ]
