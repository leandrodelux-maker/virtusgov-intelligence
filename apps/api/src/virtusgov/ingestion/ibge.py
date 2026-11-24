"""Conector IBGE Localidades (contrato: docs/integrations/ibge.md).

Sincroniza UFs (`GET /estados`) e municípios por UF (`GET /estados/{UF}/municipios?view=nivelado`).
Progresso por UF é confirmado a cada lote e registrado em checkpoint: um job reiniciado retoma
das UFs ainda não concluídas. Nada é apagado: municípios ausentes numa resposta permanecem.
"""

import unicodedata
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import Connection, Engine, text

from virtusgov.ingestion import core
from virtusgov.ingestion.http import RespostaInvalida, SourceClient

SOURCE_CODE = "ibge.localidades"
JOB_TYPE = "ibge.localidades.sincronizar"
ALLOWED_HOSTS = frozenset({"servicodados.ibge.gov.br"})


class _Modelo(BaseModel):
    model_config = ConfigDict(extra="allow", populate_by_name=True, frozen=True)


class Regiao(_Modelo):
    id: int
    sigla: Annotated[str, Field(pattern=r"^[A-Z]{1,2}$")]
    nome: str


class Estado(_Modelo):
    id: Annotated[int, Field(ge=11, le=53)]
    sigla: Annotated[str, Field(pattern=r"^[A-Z]{2}$")]
    nome: str
    regiao: Regiao


class MunicipioNivelado(_Modelo):
    municipio_id: Annotated[int, Field(alias="municipio-id", ge=1_000_000, le=9_999_999)]
    municipio_nome: Annotated[str, Field(alias="municipio-nome", min_length=2)]
    uf_id: Annotated[int, Field(alias="UF-id")]
    microrregiao_id: Annotated[int | None, Field(alias="microrregiao-id")] = None
    microrregiao_nome: Annotated[str | None, Field(alias="microrregiao-nome")] = None
    mesorregiao_id: Annotated[int | None, Field(alias="mesorregiao-id")] = None
    mesorregiao_nome: Annotated[str | None, Field(alias="mesorregiao-nome")] = None
    regiao_imediata_id: Annotated[int | None, Field(alias="regiao-imediata-id")] = None
    regiao_imediata_nome: Annotated[str | None, Field(alias="regiao-imediata-nome")] = None
    regiao_intermediaria_id: Annotated[int | None, Field(alias="regiao-intermediaria-id")] = None
    regiao_intermediaria_nome: Annotated[str | None, Field(alias="regiao-intermediaria-nome")] = (
        None
    )


def normalize_name(value: str) -> str:
    ascii_only = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    return " ".join(ascii_only.lower().split())


def build_client(fonte: core.Fonte, **kwargs: object) -> SourceClient:
    if not fonte.base_url:
        raise core.FonteNaoAtiva("fonte IBGE sem base_url")
    return SourceClient(
        base_url=fonte.base_url,
        allowed_hosts=ALLOWED_HOSTS,
        min_interval_seconds=fonte.min_interval_ms / 1000,
        **kwargs,  # type: ignore[arg-type]
    )


def _validar_lista[T: BaseModel](data: object, modelo: type[T], contexto: str) -> list[T]:
    if not isinstance(data, list) or not data:
        raise RespostaInvalida(f"{contexto}: resposta vazia ou fora do formato documentado")
    try:
        return [modelo.model_validate(item) for item in data]
    except ValidationError as exc:
        raise RespostaInvalida(
            f"{contexto}: esquema divergente do contrato ({exc.error_count()} erros)"
        ) from exc


def _upsert_estado(conn: Connection, estado: Estado, record_id: uuid.UUID) -> None:
    conn.execute(
        text(
            """
            INSERT INTO public_data.states
                (code, acronym, name, region_code, region_acronym, region_name,
                 source_record_id, updated_at)
            VALUES (:c, :a, :n, :rc, :ra, :rn, :src, now())
            ON CONFLICT (code) DO UPDATE SET
                acronym = EXCLUDED.acronym, name = EXCLUDED.name,
                region_code = EXCLUDED.region_code, region_acronym = EXCLUDED.region_acronym,
                region_name = EXCLUDED.region_name, source_record_id = EXCLUDED.source_record_id,
                updated_at = now()
            """
        ),
        {
            "c": f"{estado.id:02d}",
            "a": estado.sigla,
            "n": estado.nome,
            "rc": str(estado.regiao.id),
            "ra": estado.regiao.sigla,
            "rn": estado.regiao.nome,
            "src": record_id,
        },
    )


def _upsert_municipio(conn: Connection, m: MunicipioNivelado, record_id: uuid.UUID) -> None:
    def code(value: int | None) -> str | None:
        return str(value) if value is not None else None

    conn.execute(
        text(
            """
            INSERT INTO public_data.municipalities
                (code_ibge, name, name_normalized, state_code, microregion_code, microregion_name,
                 mesoregion_code, mesoregion_name, immediate_region_code, immediate_region_name,
                 intermediate_region_code, intermediate_region_name, source_record_id, updated_at)
            VALUES (:c, :n, :nn, :uf, :mic, :micn, :mes, :mesn, :ri, :rin, :rt, :rtn, :src, now())
            ON CONFLICT (code_ibge) DO UPDATE SET
                name = EXCLUDED.name, name_normalized = EXCLUDED.name_normalized,
                state_code = EXCLUDED.state_code,
                microregion_code = EXCLUDED.microregion_code,
                microregion_name = EXCLUDED.microregion_name,
                mesoregion_code = EXCLUDED.mesoregion_code,
                mesoregion_name = EXCLUDED.mesoregion_name,
                immediate_region_code = EXCLUDED.immediate_region_code,
                immediate_region_name = EXCLUDED.immediate_region_name,
                intermediate_region_code = EXCLUDED.intermediate_region_code,
                intermediate_region_name = EXCLUDED.intermediate_region_name,
                source_record_id = EXCLUDED.source_record_id, updated_at = now()
            """
        ),
        {
            "c": f"{m.municipio_id:07d}",
            "n": m.municipio_nome,
            "nn": normalize_name(m.municipio_nome),
            "uf": f"{m.uf_id:02d}",
            "mic": code(m.microrregiao_id),
            "micn": m.microrregiao_nome,
            "mes": code(m.mesorregiao_id),
            "mesn": m.mesorregiao_nome,
            "ri": code(m.regiao_imediata_id),
            "rin": m.regiao_imediata_nome,
            "rt": code(m.regiao_intermediaria_id),
            "rtn": m.regiao_intermediaria_nome,
            "src": record_id,
        },
    )


def sincronizar(
    engine: Engine,
    client: SourceClient,
    *,
    job_id: uuid.UUID | None = None,
    triggered_by: uuid.UUID | None = None,
    ufs: list[str] | None = None,
    heartbeat: Callable[[], None] = lambda: None,
) -> core.Contagem:
    with engine.connect() as conn:
        fonte = core.get_fonte(conn, SOURCE_CODE)
    contagem = core.Contagem()
    run_id = core.start_run(engine, fonte, "localidades", job_id=job_id, triggered_by=triggered_by)
    scope = f"job:{job_id}" if job_id else f"run:{run_id}"
    try:
        estados = _validar_lista(client.get_json("/estados"), Estado, "UFs")
        fetched = datetime.now(UTC)
        with engine.begin() as conn:
            for estado in estados:
                record_id, outcome = core.upsert_record(
                    conn,
                    source_id=fonte.id,
                    dataset="estados",
                    external_key=f"{estado.id:02d}",
                    payload=estado.model_dump(by_alias=True),
                    fetched_at=fetched,
                    run_id=run_id,
                )
                _upsert_estado(conn, estado, record_id)
                contagem.registrar(outcome)
            checkpoint = core.load_checkpoint(conn, fonte.id, "municipios", scope)

        alvo = sorted(ufs) if ufs else sorted(f"{e.id:02d}" for e in estados)
        concluidas: list[str] = list(checkpoint.get("ufs_concluidas", []))
        for uf in alvo:
            if uf in concluidas:
                continue
            municipios = _validar_lista(
                client.get_json(f"/estados/{uf}/municipios", params={"view": "nivelado"}),
                MunicipioNivelado,
                f"municípios da UF {uf}",
            )
            fetched = datetime.now(UTC)
            with engine.begin() as conn:
                for m in municipios:
                    if f"{m.uf_id:02d}" != uf:
                        raise RespostaInvalida(f"município {m.municipio_id} fora da UF {uf}")
                    record_id, outcome = core.upsert_record(
                        conn,
                        source_id=fonte.id,
                        dataset="municipios",
                        external_key=f"{m.municipio_id:07d}",
                        payload=m.model_dump(by_alias=True),
                        fetched_at=fetched,
                        run_id=run_id,
                    )
                    _upsert_municipio(conn, m, record_id)
                    contagem.registrar(outcome)
                concluidas.append(uf)
                core.save_checkpoint(
                    conn, fonte.id, "municipios", scope, {"ufs_concluidas": concluidas}
                )
            heartbeat()
    except Exception as exc:
        core.finish_run(engine, run_id, "falha", contagem, f"{type(exc).__name__}: {exc}")
        raise
    core.finish_run(engine, run_id, "sucesso", contagem)
    return contagem
