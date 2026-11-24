"""Conector SICONFI (Tesouro Nacional) — contrato: docs/integrations/siconfi.md.

Endpoints (host .../ords/cdwhprd/siconfi/tt): `/rreo` (an_exercicio, nr_periodo 1-6,
co_tipo_demonstrativo, no_anexo, id_ente) e `/extrato_entregas` (id_ente, an_referencia).
Envelope ORDS: {items, hasMore, limit, offset, count, links}; paginação por `offset`.
"""

import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict
from sqlalchemy import Engine, text

from virtusgov.ingestion import core
from virtusgov.ingestion.http import RespostaInvalida, SourceClient

SOURCE_CODE = "siconfi"
JOB_TYPE = "siconfi.rreo.sincronizar"
ALLOWED_HOSTS = frozenset({"apidatalake.tesouro.gov.br"})
MAX_PAGINAS = 50


class _Dto(BaseModel):
    model_config = ConfigDict(extra="allow", frozen=True)


class LinhaRREO(_Dto):
    exercicio: int
    demonstrativo: str | None = None
    periodo: int
    periodicidade: str | None = None
    instituicao: str | None = None
    cod_ibge: int
    populacao: int | None = None
    anexo: str
    rotulo: str | None = None
    coluna: str
    cod_conta: str
    conta: str | None = None
    valor: Decimal | None = None


class Entrega(_Dto):
    exercicio: int
    cod_ibge: int
    instituicao: str | None = None
    entregavel: str
    periodo: int
    periodicidade: str | None = None
    status_relatorio: str | None = None
    data_status: datetime | None = None
    forma_envio: str | None = None


def unidade_da_coluna(coluna: str) -> str:
    return "percentual" if "%" in coluna else "BRL"


def build_client(fonte: core.Fonte, **kwargs: Any) -> SourceClient:
    if not fonte.base_url:
        raise core.FonteNaoAtiva("fonte SICONFI sem base_url")
    return SourceClient(
        base_url=fonte.base_url,
        allowed_hosts=ALLOWED_HOSTS,
        min_interval_seconds=fonte.min_interval_ms / 1000,
        **kwargs,
    )


def _itens(client: SourceClient, caminho: str, params: dict[str, Any]) -> list[Any]:
    itens: list[Any] = []
    offset = 0
    for _ in range(MAX_PAGINAS):
        bruto = client.get_json(caminho, params={**params, "offset": offset} if offset else params)
        if not isinstance(bruto, dict) or not isinstance(bruto.get("items"), list):
            raise RespostaInvalida(f"{caminho}: envelope ORDS fora do contrato")
        itens += bruto["items"]
        if not bruto.get("hasMore"):
            return itens
        offset += int(bruto.get("limit") or len(bruto["items"]) or 1)
    raise RespostaInvalida(f"{caminho}: limite de páginas atingido")


def sincronizar_rreo(
    engine: Engine,
    client: SourceClient,
    *,
    municipio_ibge: str,
    exercicio: int,
    periodo: int,
    anexo: str | None = None,
    simplificado: bool = False,
    job_id: uuid.UUID | None = None,
    triggered_by: uuid.UUID | None = None,
    heartbeat: Callable[[], None] = lambda: None,
) -> core.Contagem:
    if not 1 <= periodo <= 6:
        raise RespostaInvalida("bimestre do RREO deve estar entre 1 e 6")
    with engine.connect() as conn:
        fonte = core.get_fonte(conn, SOURCE_CODE)
    contagem = core.Contagem()
    run_id = core.start_run(
        engine,
        fonte,
        "rreo",
        job_id=job_id,
        triggered_by=triggered_by,
        scope=f"{municipio_ibge}:{exercicio}:{periodo}",
    )
    try:
        entregas = [
            Entrega.model_validate(x)
            for x in _itens(
                client, "/extrato_entregas", {"id_ente": municipio_ibge, "an_referencia": exercicio}
            )
        ]
        params: dict[str, Any] = {
            "an_exercicio": exercicio,
            "nr_periodo": periodo,
            "id_ente": municipio_ibge,
            "co_tipo_demonstrativo": "RREO Simplificado" if simplificado else "RREO",
        }
        if anexo:
            params["no_anexo"] = anexo
        linhas = [LinhaRREO.model_validate(x) for x in _itens(client, "/rreo", params)]
        with engine.begin() as conn:
            for e in entregas:
                conn.execute(
                    text(
                        """
                    INSERT INTO public_data.fiscal_deliveries (source_id, municipality_code,
                        exercise, deliverable, period, periodicity, institution, status,
                        status_at, submission_format, updated_at)
                    VALUES (:s, :m, :ex, :ent, :p, :per, :inst, :st, :dt, :fmt, now())
                    ON CONFLICT (source_id, municipality_code, exercise, deliverable, period,
                                 institution)
                    DO UPDATE SET periodicity = EXCLUDED.periodicity, status = EXCLUDED.status,
                        status_at = EXCLUDED.status_at,
                        submission_format = EXCLUDED.submission_format, updated_at = now()
                    """
                    ),
                    {
                        "s": fonte.id,
                        "m": f"{e.cod_ibge:07d}",
                        "ex": e.exercicio,
                        "ent": e.entregavel,
                        "p": e.periodo,
                        "per": e.periodicidade,
                        "inst": e.instituicao or "",
                        "st": e.status_relatorio,
                        "dt": e.data_status,
                        "fmt": e.forma_envio,
                    },
                )
            for ln in linhas:
                if f"{ln.cod_ibge:07d}" != municipio_ibge or ln.exercicio != exercicio:
                    raise RespostaInvalida("linha do RREO fora do ente/exercício solicitado")
                chave = (
                    f"{municipio_ibge}|{ln.exercicio}|{ln.periodo}|{ln.anexo}|"
                    f"{ln.rotulo or ''}|{ln.coluna}|{ln.cod_conta}|{ln.conta or ''}"
                )
                rec, outcome = core.upsert_record(
                    conn,
                    source_id=fonte.id,
                    dataset="rreo",
                    external_key=chave,
                    payload=ln.model_dump(mode="json"),
                    fetched_at=datetime.now(UTC),
                    run_id=run_id,
                )
                contagem.registrar(outcome)
                conn.execute(
                    text(
                        """
                    INSERT INTO public_data.fiscal_observations (id, source_id, dataset,
                        municipality_code, exercise, period, periodicity, statement_type,
                        institution, annex, label, column_name, account_code, account_name,
                        unit, value, population, source_record_id, updated_at)
                    VALUES (:id, :s, 'rreo', :m, :ex, :p, :per, :tipo, :inst, :anx, :rot, :col,
                            :cod, :conta, :un, :v, :pop, :rec, now())
                    ON CONFLICT (source_id, dataset, municipality_code, exercise, period, annex,
                                 label, column_name, account_code, account_name)
                    DO UPDATE SET value = EXCLUDED.value, population = EXCLUDED.population,
                        institution = EXCLUDED.institution,
                        unit = EXCLUDED.unit, source_record_id = EXCLUDED.source_record_id,
                        updated_at = now()
                    """
                    ),
                    {
                        "id": uuid.uuid7(),
                        "s": fonte.id,
                        "m": municipio_ibge,
                        "ex": ln.exercicio,
                        "p": ln.periodo,
                        "per": ln.periodicidade,
                        "tipo": ln.demonstrativo,
                        "inst": ln.instituicao,
                        "anx": ln.anexo,
                        "rot": ln.rotulo or "",
                        "col": ln.coluna,
                        "cod": ln.cod_conta,
                        "conta": ln.conta or "",
                        "un": unidade_da_coluna(ln.coluna),
                        "v": ln.valor,
                        "pop": ln.populacao,
                        "rec": rec,
                    },
                )
        heartbeat()
    except Exception as exc:
        core.finish_run(engine, run_id, "falha", contagem, f"{type(exc).__name__}: {exc}")
        raise
    core.finish_run(engine, run_id, "sucesso", contagem)
    return contagem
