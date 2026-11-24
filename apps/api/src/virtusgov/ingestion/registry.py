"""Registro dos handlers de job e agendamentos dos conectores (importado pelo worker)."""

import os
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from sqlalchemy import Connection

from virtusgov import email_fila, manutencao
from virtusgov.alertas import processamento
from virtusgov.config import AppSettings
from virtusgov.ingestion import (
    cgu,
    cgu_convenios,
    cgu_download,
    cgu_sancoes,
    core,
    ibge,
    pncp,
    siconfi,
    transferegov,
)
from virtusgov.logging import get_logger
from virtusgov.mail import build_mailer
from virtusgov.queue import jobs
from virtusgov.queue.scheduler import Schedule
from virtusgov.storage import LocalStorage
from virtusgov.worker.__main__ import SCHEDULES, JobContext, register

log = get_logger(__name__)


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


@register(processamento.JOB_TYPE)
def _alertas(ctx: JobContext) -> None:
    """Configuração de e-mail/WAHA e SESSION_SECRET (igual ao da API) lidos do ambiente."""
    resultado = processamento.processar(
        ctx.engine, AppSettings(), datetime.now(UTC), heartbeat=ctx.heartbeat
    )
    envio = resultado.envio
    log.info(
        "alertas_ciclo",
        eventos=sum(resultado.eventos.values()),
        geradas=resultado.geradas,
        enviados=envio.enviados if envio else 0,
        falhas=envio.falhas if envio else 0,
    )


def _enfileirar_alertas(conn: Connection) -> None:
    jobs.enqueue(conn, processamento.JOB_TYPE, {}, dedupe_key=processamento.JOB_TYPE)


SCHEDULES.append(
    Schedule(name="alertas.processar", every=timedelta(minutes=10), enqueue=_enfileirar_alertas)
)


@register(manutencao.JOB_TYPE)
def _manutencao(ctx: JobContext) -> None:
    """Limpeza, expurgo por retenção/encerramento e exportações vencidas (P12, P16, P28)."""
    settings = AppSettings()
    manutencao.executar(
        ctx.engine,
        LocalStorage(settings.storage_root),
        carencia_dias=settings.manutencao_carencia_dias,
        remover_orfaos=settings.manutencao_remover_orfaos,
        heartbeat=ctx.heartbeat,
    )


def _enfileirar_manutencao(conn: Connection) -> None:
    jobs.enqueue(conn, manutencao.JOB_TYPE, {}, dedupe_key=manutencao.JOB_TYPE)


SCHEDULES.append(
    Schedule(name="manutencao.diaria", every=timedelta(days=1), enqueue=_enfileirar_manutencao)
)


@register(email_fila.JOB_TYPE)
def _email(ctx: JobContext) -> None:
    """Reenvio da fila de e-mail transacional (P13); a API já tentou logo após responder."""
    settings = AppSettings()
    res = email_fila.enviar(ctx.engine, settings, build_mailer(settings), limite=100)
    if res.enviados or res.falhas:
        log.info("email_fila_ciclo", enviados=res.enviados, falhas=res.falhas)


def _enfileirar_email(conn: Connection) -> None:
    jobs.enqueue(conn, email_fila.JOB_TYPE, {}, dedupe_key=email_fila.JOB_TYPE)


SCHEDULES.append(
    Schedule(name="email.enviar", every=timedelta(minutes=1), enqueue=_enfileirar_email)
)


@register(cgu_download.JOB_TYPE)
def _cgu_download(ctx: JobContext) -> None:
    """Download oficial de emendas (dados abertos, sem chave), recortado por UF."""
    settings = AppSettings()
    ufs = ctx.job.payload.get("ufs") or [
        u.strip() for u in settings.dados_abertos_ufs.split(",") if u.strip()
    ]
    with ctx.engine.connect() as conn:
        fonte = core.get_fonte(conn, cgu_download.SOURCE_CODE)
    client = cgu_download.build_client(fonte)
    try:
        solicitante = ctx.job.payload.get("solicitado_por")
        cgu_download.sincronizar(
            ctx.engine,
            client,
            ufs=[str(u) for u in ufs],
            job_id=ctx.job.id,
            triggered_by=uuid.UUID(solicitante) if solicitante else None,
            heartbeat=ctx.heartbeat,
            diretorio_temporario=Path(settings.storage_root) / ".downloads",
        )
    finally:
        client.close()


def _enfileirar_cgu_download(conn: Connection) -> None:
    if AppSettings().dados_abertos_ufs.strip():
        jobs.enqueue(conn, cgu_download.JOB_TYPE, {}, dedupe_key=cgu_download.JOB_TYPE)


SCHEDULES.append(
    Schedule(
        name="cgu.download.emendas.semanal",
        every=timedelta(days=7),
        enqueue=_enfileirar_cgu_download,
    )
)


@register(transferegov.JOB_TYPE)
def _transferegov(ctx: JobContext) -> None:
    """Planos de ação das transferências especiais (API pública, sem chave), por UF."""
    ufs = ctx.job.payload.get("ufs") or [
        u.strip() for u in AppSettings().dados_abertos_ufs.split(",") if u.strip()
    ]
    with ctx.engine.connect() as conn:
        fonte = core.get_fonte(conn, transferegov.SOURCE_CODE)
    client = transferegov.build_client(fonte)
    try:
        solicitante = ctx.job.payload.get("solicitado_por")
        transferegov.sincronizar(
            ctx.engine,
            client,
            ufs=[str(u) for u in ufs],
            job_id=ctx.job.id,
            triggered_by=uuid.UUID(solicitante) if solicitante else None,
            heartbeat=ctx.heartbeat,
        )
    finally:
        client.close()


def _enfileirar_transferegov(conn: Connection) -> None:
    if AppSettings().dados_abertos_ufs.strip():
        jobs.enqueue(conn, transferegov.JOB_TYPE, {}, dedupe_key=transferegov.JOB_TYPE)


SCHEDULES.append(
    Schedule(
        name="transferegov.especiais.semanal",
        every=timedelta(days=7),
        enqueue=_enfileirar_transferegov,
    )
)
