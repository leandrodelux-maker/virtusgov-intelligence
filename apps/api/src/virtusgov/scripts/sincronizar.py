"""Executa uma sincronização AGORA, pela fila (mesmo caminho do worker).

Uso (a partir de apps/api, com INGESTION_DATABASE_URL do papel virtus_ingestion):
    uv run python -m virtusgov.scripts.sincronizar ibge.localidades [--uf 52 --uf 53]
Enfileira o job (respeitando dedupe) e o processa uma vez neste processo.
"""

import argparse
import os
import sys

from sqlalchemy import text

import virtusgov.ingestion.registry  # noqa: F401 — registra handlers
from virtusgov.api.routes.dados import JOB_POR_FONTE
from virtusgov.db.engine import make_engine
from virtusgov.ingestion import core
from virtusgov.logging import configure_logging
from virtusgov.queue import jobs
from virtusgov.worker.__main__ import Worker


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Sincroniza uma fonte oficial agora.")
    parser.add_argument("fonte", choices=sorted(JOB_POR_FONTE))
    parser.add_argument("--uf", action="append", default=None, help="código IBGE da UF (ex.: 52)")
    parser.add_argument("--ano", type=int, default=None, help="exercício (CGU)")
    parser.add_argument("--codigo-emenda", default=None, help="código da emenda (CGU)")
    parser.add_argument("--municipio", default=None, help="código IBGE (PNCP)")
    parser.add_argument("--desde", default=None, help="data inicial AAAA-MM-DD (PNCP)")
    parser.add_argument("--ate", default=None, help="data final AAAA-MM-DD (PNCP)")
    parser.add_argument("--exercicio", type=int, default=None, help="exercício (SICONFI)")
    parser.add_argument("--periodo", type=int, default=None, help="bimestre 1-6 (SICONFI)")
    parser.add_argument("--anexo", default=None, help='ex.: "RREO-Anexo 01" (SICONFI)')
    args = parser.parse_args(argv)
    url = os.environ.get("INGESTION_DATABASE_URL")
    if not url:
        print("Defina INGESTION_DATABASE_URL (papel virtus_ingestion).", file=sys.stderr)
        return 2
    configure_logging(os.environ.get("LOG_LEVEL", "INFO"))
    engine = make_engine(url, pool_size=3)
    job_type = JOB_POR_FONTE[args.fonte]
    with engine.begin() as conn:
        fonte = core.get_fonte(conn, args.fonte)
        payload: dict[str, object] = {"ufs": sorted(set(args.uf))} if args.uf else {}
        if args.ano is not None:
            payload["ano"] = args.ano
        if args.codigo_emenda:
            payload["codigo_emenda"] = args.codigo_emenda
        if args.municipio and args.exercicio:
            payload.update(
                municipio_ibge=args.municipio,
                exercicio=args.exercicio,
                periodo=args.periodo,
                anexo=args.anexo,
            )
        elif args.municipio:
            payload.update(
                municipio_ibge=args.municipio, data_inicial=args.desde, data_final=args.ate
            )
        job_id = jobs.enqueue(conn, job_type, payload, dedupe_key=job_type, source_id=fonte.id)
    if job_id is None:
        print("Já existe um job desta fonte na fila; o worker irá processá-lo.", file=sys.stderr)
        return 1
    worker = Worker(engine)
    while worker.run_once():
        with engine.connect() as conn:
            status = conn.execute(
                text("SELECT status FROM ingestion.jobs WHERE id = :i"), {"i": job_id}
            ).scalar()
        if status in {"succeeded", "dead"}:
            break
    with engine.connect() as conn:
        row = conn.execute(
            text(
                "SELECT j.status, r.records_seen, r.records_new, r.records_changed, "
                "r.records_unchanged, r.error FROM ingestion.jobs j "
                "LEFT JOIN ingestion.sync_runs r ON r.job_id = j.id WHERE j.id = :i "
                "ORDER BY r.started_at DESC LIMIT 1"
            ),
            {"i": job_id},
        ).one()
    engine.dispose()
    print(
        f"job {job_id}: {row.status} | vistos={row.records_seen} novos={row.records_new} "
        f"alterados={row.records_changed} inalterados={row.records_unchanged}"
        + (f" | erro: {row.error}" if row.error else "")
    )
    return 0 if row.status == "succeeded" else 1


if __name__ == "__main__":
    raise SystemExit(main())
