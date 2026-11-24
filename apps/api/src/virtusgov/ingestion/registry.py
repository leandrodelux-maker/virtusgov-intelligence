"""Registro dos handlers de job e agendamentos dos conectores (importado pelo worker)."""

import os
import uuid
from datetime import date, timedelta

from sqlalchemy import Connection

from virtusgov.ingestion import cgu, cgu_convenios, cgu_sancoes, core, ibge, pncp, siconfi
from virtusgov.queue import jobs
from virtusgov.queue.scheduler import Schedule
from virtusgov.worker.__main__ import SCHEDULES, JobContext, register


@register(ibge.JOB_TYPE)
def _ibge_localidades(ctx: JobContext) -> None:
    with ctx.engine.connect() as conn:
        fonte = core.get_fonte(conn, ibge.SOURCE_CODE)
    client = ibge.build_client(fonte)
    try:
        solicitante = ctx.job.payload.get("solicitado_por")
        ufs = ctx.job.payload.get("ufs")
        ibge.sincronizar(
            ctx.engine,
            client,
            job_id=ctx.job.id,
            triggered_by=uuid.UUID(solicitante) if solicitante else None,
            ufs=[str(u) for u in ufs] if ufs else None,
            heartbeat=ctx.heartbeat,
        )
    finally:
        client.close()


@register(cgu.JOB_TYPE)
def _cgu_emendas(ctx: JobContext) -> None:
    """Chave lida do ambiente do worker (CGU_API_KEY), nunca do payload do job."""
    with ctx.engine.connect() as conn:
        fonte = core.get_fonte(conn, cgu.SOURCE_CODE)
    client = cgu.build_client(fonte, os.environ.get("CGU_API_KEY"))
    try:
        solicitante = ctx.job.payload.get("solicitado_por")
        cgu.sincronizar_emendas(
            ctx.engine,
            client,
            ano=int(ctx.job.payload["ano"]),
            codigo_emenda=ctx.job.payload.get("codigo_emenda"),
            job_id=ctx.job.id,
            triggered_by=uuid.UUID(solicitante) if solicitante else None,
            heartbeat=ctx.heartbeat,
        )
    finally:
        client.close()


@register(cgu_convenios.JOB_TYPE)
def _cgu_convenios(ctx: JobContext) -> None:
    with ctx.engine.connect() as conn:
        fonte = core.get_fonte(conn, cgu.SOURCE_CODE)
    client = cgu.build_client(fonte, os.environ.get("CGU_API_KEY"))
    try:
        solicitante = ctx.job.payload.get("solicitado_por")
        cgu_convenios.sincronizar_convenios(
            ctx.engine,
            client,
            codigo_ibge=str(ctx.job.payload["codigo_ibge"]),
            job_id=ctx.job.id,
            triggered_by=uuid.UUID(solicitante) if solicitante else None,
            heartbeat=ctx.heartbeat,
        )
    finally:
        client.close()


@register(pncp.JOB_TYPE)
def _pncp_contratacoes(ctx: JobContext) -> None:
    with ctx.engine.connect() as conn:
        fonte = core.get_fonte(conn, pncp.SOURCE_CODE)
    client = pncp.build_client(fonte)
    try:
        p = ctx.job.payload
        solicitante = p.get("solicitado_por")
        pncp.sincronizar(
            ctx.engine,
            client,
            municipio_ibge=str(p["municipio_ibge"]),
            data_inicial=date.fromisoformat(p["data_inicial"]),
            data_final=date.fromisoformat(p["data_final"]),
            modalidades=[int(m) for m in p["modalidades"]] if p.get("modalidades") else None,
            job_id=ctx.job.id,
            triggered_by=uuid.UUID(solicitante) if solicitante else None,
            heartbeat=ctx.heartbeat,
        )
    finally:
        client.close()


@register(cgu_sancoes.JOB_TYPE)
def _cgu_sancoes(ctx: JobContext) -> None:
    with ctx.engine.connect() as conn:
        fonte = core.get_fonte(conn, cgu.SOURCE_CODE)
    client = cgu.build_client(fonte, os.environ.get("CGU_API_KEY"))
    try:
        solicitante = ctx.job.payload.get("solicitado_por")
        cgu_sancoes.consultar(
            ctx.engine,
            client,
            cnpj=str(ctx.job.payload["cnpj"]),
            job_id=ctx.job.id,
            triggered_by=uuid.UUID(solicitante) if solicitante else None,
            heartbeat=ctx.heartbeat,
        )
    finally:
        client.close()


@register(siconfi.JOB_TYPE)
def _siconfi_rreo(ctx: JobContext) -> None:
    with ctx.engine.connect() as conn:
        fonte = core.get_fonte(conn, siconfi.SOURCE_CODE)
    client = siconfi.build_client(fonte)
    try:
        p = ctx.job.payload
        siconfi.sincronizar_rreo(
            ctx.engine,
            client,
            municipio_ibge=str(p["municipio_ibge"]),
            exercicio=int(p["exercicio"]),
            periodo=int(p["periodo"]),
            anexo=p.get("anexo"),
            job_id=ctx.job.id,
            heartbeat=ctx.heartbeat,
        )
    finally:
        client.close()


def _enfileirar_ibge(conn: Connection) -> None:
    fonte = core.get_fonte(conn, ibge.SOURCE_CODE)
    jobs.enqueue(conn, ibge.JOB_TYPE, {}, dedupe_key=ibge.JOB_TYPE, source_id=fonte.id)


SCHEDULES.append(
    Schedule(name="ibge.localidades.mensal", every=timedelta(days=30), enqueue=_enfileirar_ibge)
)
