"""Sanções CEIS, CNEP e CEPIM — CGU (contrato: docs/integrations/cgu.md, seção Sanções).

Consulta SOMENTE por CNPJ normalizado (nunca por nome: homônimos). Cada consulta vira uma
execução (`sync_runs`, dataset `sancoes`, escopo = CNPJ) — base do comprovante de consulta.
"""

import re
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict
from sqlalchemy import Engine, text

from virtusgov.documentos import normalizar_cnpj
from virtusgov.ingestion import core
from virtusgov.ingestion.cgu import SOURCE_CODE, _paginas, parse_data
from virtusgov.ingestion.http import SourceClient

JOB_TYPE = "cgu.sancoes.consultar"
CADASTROS = {
    "CEIS": ("/ceis", "codigoSancionado"),
    "CNEP": ("/cnep", "codigoSancionado"),
    "CEPIM": ("/cepim", "cnpjSancionado"),
}


class _Dto(BaseModel):
    model_config = ConfigDict(extra="allow", frozen=True)


class Nomeado(_Dto):
    nome: str | None = None
    siglaUf: str | None = None  # noqa: N815
    codigoFormatado: str | None = None  # noqa: N815
    cnpjFormatado: str | None = None  # noqa: N815
    razaoSocialReceita: str | None = None  # noqa: N815


class Tipo(_Dto):
    descricaoResumida: str | None = None  # noqa: N815
    descricaoPortal: str | None = None  # noqa: N815


class Fundamento(_Dto):
    codigo: str | None = None
    descricao: str | None = None


class Sancao(_Dto):
    id: int
    dataInicioSancao: str | None = None  # noqa: N815
    dataFimSancao: str | None = None  # noqa: N815
    dataPublicacaoSancao: str | None = None  # noqa: N815
    tipoSancao: Tipo | None = None  # noqa: N815
    orgaoSancionador: Nomeado | None = None  # noqa: N815
    sancionado: Nomeado | None = None
    pessoa: Nomeado | None = None
    pessoaJuridica: Nomeado | None = None  # noqa: N815 — CEPIM
    fundamentacao: list[Fundamento] | None = None
    numeroProcesso: str | None = None  # noqa: N815
    valorMulta: Decimal | None = None  # noqa: N815
    motivo: str | None = None
    linkPublicacao: str | None = None  # noqa: N815
    orgaoSuperior: Nomeado | None = None  # noqa: N815


def _documento_do_registro(s: Sancao) -> str | None:
    for fonte in (s.pessoaJuridica, s.pessoa, s.sancionado):
        bruto = (fonte.cnpjFormatado or fonte.codigoFormatado) if fonte else None
        digitos = re.sub(r"\D", "", bruto or "")
        if len(digitos) == 14:
            return digitos
    return None


def consultar(
    engine: Engine,
    client: SourceClient,
    *,
    cnpj: str,
    job_id: uuid.UUID | None = None,
    triggered_by: uuid.UUID | None = None,
    heartbeat: Callable[[], None] = lambda: None,
) -> core.Contagem:
    cnpj = normalizar_cnpj(cnpj)
    with engine.connect() as conn:
        fonte = core.get_fonte(conn, SOURCE_CODE)
    contagem = core.Contagem()
    run_id = core.start_run(
        engine, fonte, "sancoes", job_id=job_id, triggered_by=triggered_by, scope=cnpj
    )
    try:
        for cadastro, (caminho, parametro) in CADASTROS.items():
            for bruto in _paginas(client, caminho, {parametro: cnpj}):
                s = Sancao.model_validate(bruto)
                documento = _documento_do_registro(s)
                if documento != cnpj:
                    continue  # nunca atribuir sanção de outro documento (homônimos, filtros)
                with engine.begin() as conn:
                    rec, outcome = core.upsert_record(
                        conn,
                        source_id=fonte.id,
                        dataset=f"sancoes.{cadastro.lower()}",
                        external_key=str(s.id),
                        payload=s.model_dump(mode="json"),
                        fetched_at=datetime.now(UTC),
                        run_id=run_id,
                    )
                    contagem.registrar(outcome)
                    _gravar(conn, fonte.id, cadastro, s, documento, rec)
            heartbeat()
    except Exception as exc:
        core.finish_run(engine, run_id, "falha", contagem, f"{type(exc).__name__}: {exc}")
        raise
    core.finish_run(engine, run_id, "sucesso", contagem)
    return contagem


def _gravar(
    conn: Any, source_id: uuid.UUID, cadastro: str, s: Sancao, documento: str, rec: uuid.UUID
) -> None:
    sujeito = s.pessoaJuridica or s.sancionado or s.pessoa
    fund = (
        "; ".join(f"{f.codigo or ''} {f.descricao or ''}".strip() for f in (s.fundamentacao or []))
        or None
    )
    orgao = s.orgaoSancionador or s.orgaoSuperior
    conn.execute(
        text(
            """
        INSERT INTO public_data.sanctions (id, source_id, registry, external_id, subject_document,
            subject_name, sanction_type, start_date, end_date, publication_date,
            sanctioning_body, body_uf, legal_basis, process_number, fine_amount, reason,
            publication_link, source_record_id, updated_at)
        VALUES (:id, :src, :reg, :ext, :doc, :nome, :tipo, :ini, :fim, :pub, :org, :uf, :fund,
                :proc, :multa, :motivo, :link, :rec, now())
        ON CONFLICT (source_id, registry, external_id) DO UPDATE SET
            subject_document = EXCLUDED.subject_document, subject_name = EXCLUDED.subject_name,
            sanction_type = EXCLUDED.sanction_type, start_date = EXCLUDED.start_date,
            end_date = EXCLUDED.end_date, publication_date = EXCLUDED.publication_date,
            sanctioning_body = EXCLUDED.sanctioning_body, body_uf = EXCLUDED.body_uf,
            legal_basis = EXCLUDED.legal_basis, process_number = EXCLUDED.process_number,
            fine_amount = EXCLUDED.fine_amount, reason = EXCLUDED.reason,
            publication_link = EXCLUDED.publication_link,
            source_record_id = EXCLUDED.source_record_id, updated_at = now()
        """
        ),
        {
            "id": uuid.uuid7(),
            "src": source_id,
            "reg": cadastro,
            "ext": str(s.id),
            "doc": documento,
            "nome": (sujeito.razaoSocialReceita or sujeito.nome) if sujeito else None,
            "tipo": s.tipoSancao.descricaoResumida if s.tipoSancao else None,
            "ini": parse_data(s.dataInicioSancao),
            "fim": parse_data(s.dataFimSancao),
            "pub": parse_data(s.dataPublicacaoSancao),
            "org": orgao.nome if orgao else None,
            "uf": orgao.siglaUf if orgao else None,
            "fund": fund,
            "proc": s.numeroProcesso,
            "multa": None if s.valorMulta is None else s.valorMulta.quantize(Decimal("0.01")),
            "motivo": s.motivo,
            "link": s.linkPublicacao,
            "rec": rec,
        },
    )
