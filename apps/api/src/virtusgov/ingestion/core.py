"""Núcleo da ingestão: fontes, execuções (sync_runs), checkpoints e registros brutos versionados.

Registro bruto (public_data.source_records): o payload original é guardado com hash SHA-256
canônico. Mesmo conteúdo → "inalterado" (nada é gravado). Conteúdo diferente → a versão
corrente é marcada como substituída e uma nova versão é inserida (histórico preservado).
"""

import hashlib
import json
import uuid
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any, Literal

from sqlalchemy import Connection, Engine, text

from virtusgov.ids import new_id
from virtusgov.queue.jobs import sanitize_error

Outcome = Literal["novo", "alterado", "inalterado"]


class FonteNaoAtiva(Exception):
    """A fonte não está ativa (contrato não verificado ou desativada)."""


@dataclass(frozen=True, slots=True)
class Fonte:
    id: uuid.UUID
    code: str
    base_url: str | None
    status: str
    min_interval_ms: int


@dataclass
class Contagem:
    vistos: int = 0
    novos: int = 0
    alterados: int = 0
    inalterados: int = 0
    ignorados: int = 0
    _por_tipo: dict[str, int] = field(default_factory=dict, repr=False)

    def registrar(self, outcome: Outcome) -> None:
        self.vistos += 1
        if outcome == "novo":
            self.novos += 1
        elif outcome == "alterado":
            self.alterados += 1
        else:
            self.inalterados += 1


def canonical_hash(payload: Any) -> bytes:
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).digest()


def get_fonte(conn: Connection, code: str, *, exigir_ativa: bool = True) -> Fonte:
    row = conn.execute(
        text(
            "SELECT id, code, base_url, status, min_interval_ms FROM public_data.sources "
            "WHERE code = :c"
        ),
        {"c": code},
    ).first()
    if row is None:
        raise FonteNaoAtiva(f"fonte {code} não cadastrada")
    if exigir_ativa and row.status != "ativo":
        raise FonteNaoAtiva(f"fonte {code} não está ativa (status: {row.status})")
    return Fonte(row.id, row.code, row.base_url, row.status, row.min_interval_ms)


def upsert_record(
    conn: Connection,
    *,
    source_id: uuid.UUID,
    dataset: str,
    external_key: str,
    payload: Any,
    fetched_at: datetime,
    run_id: uuid.UUID | None,
    reference_date: date | None = None,
) -> tuple[uuid.UUID, Outcome]:
    digest = canonical_hash(payload)
    current = conn.execute(
        text(
            """
            SELECT id, version, payload_hash FROM public_data.source_records
             WHERE source_id = :s AND dataset = :d AND external_key = :k
               AND superseded_at IS NULL
             FOR UPDATE
            """
        ),
        {"s": source_id, "d": dataset, "k": external_key},
    ).first()
    if current is not None and bytes(current.payload_hash) == digest:
        return current.id, "inalterado"
    if current is not None:
        conn.execute(
            text("UPDATE public_data.source_records SET superseded_at = now() WHERE id = :id"),
            {"id": current.id},
        )
    record_id = new_id()
    conn.execute(
        text(
            """
            INSERT INTO public_data.source_records
                (id, source_id, dataset, external_key, version, payload, payload_hash,
                 fetched_at, reference_date, sync_run_id)
            VALUES (:id, :s, :d, :k, :v, CAST(:p AS jsonb), :h, :f, :r, :run)
            """
        ),
        {
            "id": record_id,
            "s": source_id,
            "d": dataset,
            "k": external_key,
            "v": (current.version + 1) if current is not None else 1,
            "p": json.dumps(payload, ensure_ascii=False),
            "h": digest,
            "f": fetched_at,
            "r": reference_date,
            "run": run_id,
        },
    )
    return record_id, ("alterado" if current is not None else "novo")


def start_run(
    engine: Engine,
    fonte: Fonte,
    dataset: str,
    *,
    job_id: uuid.UUID | None,
    triggered_by: uuid.UUID | None,
    scope: str | None = None,
) -> uuid.UUID:
    run_id = new_id()
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                INSERT INTO ingestion.sync_runs
                    (id, source_id, dataset, job_id, triggered_by, scope)
                VALUES (:id, :s, :d, :j, :t, :sc)
                """
            ),
            {
                "id": run_id,
                "s": fonte.id,
                "d": dataset,
                "j": job_id,
                "t": triggered_by,
                "sc": scope,
            },
        )
    return run_id


def finish_run(
    engine: Engine,
    run_id: uuid.UUID,
    status: Literal["sucesso", "falha", "parcial"],
    contagem: Contagem,
    error: str | None = None,
) -> None:
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                UPDATE ingestion.sync_runs
                   SET status = :st, finished_at = now(), records_seen = :v,
                       records_new = :n, records_changed = :a, records_unchanged = :i,
                       error = :e
                 WHERE id = :id
                """
            ),
            {
                "id": run_id,
                "st": status,
                "v": contagem.vistos,
                "n": contagem.novos,
                "a": contagem.alterados,
                "i": contagem.inalterados,
                "e": sanitize_error(error) if error else None,
            },
        )


def load_checkpoint(
    conn: Connection, source_id: uuid.UUID, dataset: str, scope: str
) -> dict[str, Any]:
    row = conn.execute(
        text(
            "SELECT cursor FROM ingestion.checkpoints "
            "WHERE source_id = :s AND dataset = :d AND scope = :sc"
        ),
        {"s": source_id, "d": dataset, "sc": scope},
    ).first()
    return dict(row.cursor) if row else {}


def save_checkpoint(
    conn: Connection, source_id: uuid.UUID, dataset: str, scope: str, cursor: dict[str, Any]
) -> None:
    conn.execute(
        text(
            """
            INSERT INTO ingestion.checkpoints (source_id, dataset, scope, cursor, updated_at)
            VALUES (:s, :d, :sc, CAST(:c AS jsonb), now())
            ON CONFLICT (source_id, dataset, scope)
            DO UPDATE SET cursor = EXCLUDED.cursor, updated_at = now()
            """
        ),
        {"s": source_id, "d": dataset, "sc": scope, "c": json.dumps(cursor)},
    )
