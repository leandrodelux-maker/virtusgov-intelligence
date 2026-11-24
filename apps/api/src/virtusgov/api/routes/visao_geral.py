"""Visão geral: somente contagens e somas reais da base consolidada (nenhum indicador inventado).

Valores da organização são somados POR FASE sobre documentos distintos favorecidos ao CNPJ da
organização; fases nunca são somadas entre si e saldo não é inferido.
"""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy import text

from virtusgov.api.context import SessionInfo, auth, session_tx

router = APIRouter(tags=["visão geral"])
Sessao = Annotated[SessionInfo, Depends(auth())]


class MunicipioRef(BaseModel):
    codigo_ibge: str
    nome: str
    uf: str


class OrganizacaoResumoGeral(BaseModel):
    id: uuid.UUID
    nome: str
    tipo: str
    cnpj: str | None
    municipio: MunicipioRef | None


class DadosPublicos(BaseModel):
    ufs: int
    municipios: int
    emendas: int
    documentos_financeiros: int


class Fontes(BaseModel):
    total: int
    ativas: int
    nao_verificadas: int
    ultima_sincronizacao: datetime | None


class EmendasDaOrganizacao(BaseModel):
    disponivel: bool
    motivo: str | None
    emendas: int
    documentos: int
    empenhado: Decimal | None
    liquidado: Decimal | None
    pago: Decimal | None


class VisaoGeral(BaseModel):
    organizacao: OrganizacaoResumoGeral | None
    dados_publicos: DadosPublicos
    fontes: Fontes
    emendas_da_organizacao: EmendasDaOrganizacao


@router.get("/visao-geral", response_model=VisaoGeral, summary="Visão geral (dados reais)")
def visao_geral(request: Request, info: Sessao) -> VisaoGeral:
    with session_tx(request, info) as conn:
        org = None
        if info.organization_id:
            o = conn.execute(
                text(
                    """
                    SELECT o.id, o.name, o.type, o.cnpj, m.code_ibge, m.name AS mun, s.acronym
                      FROM core.organizations o
                      LEFT JOIN public_data.municipalities m
                             ON m.code_ibge = o.municipality_code_ibge
                      LEFT JOIN public_data.states s ON s.code = m.state_code
                     WHERE o.id = core.current_org_id()
                    """
                )
            ).first()
            if o is not None:
                org = OrganizacaoResumoGeral(
                    id=o.id,
                    nome=o.name,
                    tipo=o.type,
                    cnpj=o.cnpj,
                    municipio=MunicipioRef(codigo_ibge=o.code_ibge, nome=o.mun, uf=o.acronym)
                    if o.code_ibge
                    else None,
                )
        d = conn.execute(
            text(
                """
                SELECT (SELECT count(*) FROM public_data.states) AS ufs,
                       (SELECT count(*) FROM public_data.municipalities) AS municipios,
                       (SELECT count(*) FROM public_data.amendments) AS emendas,
                       (SELECT count(*) FROM public_data.financial_documents) AS documentos,
                       (SELECT count(*) FROM public_data.sources) AS fontes,
                       (SELECT count(*) FROM public_data.sources WHERE status = 'ativo') AS ativas,
                       (SELECT count(*) FROM public_data.sources
                         WHERE status = 'nao_verificado') AS nao_verificadas,
                       (SELECT max(finished_at) FROM ingestion.sync_runs
                         WHERE status = 'sucesso') AS ultima
                """
            )
        ).one()
        if org is None:
            emendas_org = EmendasDaOrganizacao(
                disponivel=False,
                motivo="Selecione uma organização.",
                emendas=0,
                documentos=0,
                empenhado=None,
                liquidado=None,
                pago=None,
            )
        elif not org.cnpj:
            emendas_org = EmendasDaOrganizacao(
                disponivel=False,
                motivo="A organização não tem CNPJ cadastrado.",
                emendas=0,
                documentos=0,
                empenhado=None,
                liquidado=None,
                pago=None,
            )
        else:
            e = conn.execute(
                text(
                    """
                    WITH docs AS (
                        SELECT document_code, phase, amount
                          FROM public_data.financial_documents WHERE favored_code = :cnpj
                    )
                    SELECT (SELECT count(DISTINCT ad.amendment_id)
                              FROM public_data.amendment_documents ad
                              JOIN docs USING (document_code)) AS emendas,
                           count(*) AS documentos,
                           sum(amount) FILTER (WHERE phase = 'empenho') AS empenhado,
                           sum(amount) FILTER (WHERE phase = 'liquidacao') AS liquidado,
                           sum(amount) FILTER (WHERE phase = 'pagamento') AS pago
                      FROM docs
                    """
                ),
                {"cnpj": org.cnpj},
            ).one()
            emendas_org = EmendasDaOrganizacao(
                disponivel=True,
                motivo=None,
                emendas=e.emendas,
                documentos=e.documentos,
                empenhado=e.empenhado,
                liquidado=e.liquidado,
                pago=e.pago,
            )
    return VisaoGeral(
        organizacao=org,
        dados_publicos=DadosPublicos(
            ufs=d.ufs,
            municipios=d.municipios,
            emendas=d.emendas,
            documentos_financeiros=d.documentos,
        ),
        fontes=Fontes(
            total=d.fontes,
            ativas=d.ativas,
            nao_verificadas=d.nao_verificadas,
            ultima_sincronizacao=d.ultima,
        ),
        emendas_da_organizacao=emendas_org,
    )
