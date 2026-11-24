"""Convênios do Poder Executivo Federal — CGU `GET /convenios` (contrato: docs/integrations/cgu.md).

Diferente das emendas, o `ConvenioDTO` declara valores como `number` e datas como `date` (ISO).
O cliente HTTP já lê números decimais como Decimal (nunca float). A fonte CGU permanece
desativada até validação real com chave nova (P2).
"""

import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict
from sqlalchemy import Engine, text

from virtusgov.ingestion import core
from virtusgov.ingestion.cgu import SOURCE_CODE, _paginas, _validar, parse_data
from virtusgov.ingestion.http import RespostaInvalida, SourceClient

JOB_TYPE = "cgu.convenios.sincronizar"
_CENTAVOS = Decimal("0.01")


class _Dto(BaseModel):
    model_config = ConfigDict(extra="allow", frozen=True)


class Dim(_Dto):
    codigo: str | None = None
    objeto: str | None = None
    numero: str | None = None


class Pessoa(_Dto):
    cnpjFormatado: str | None = None  # noqa: N815
    cpfFormatado: str | None = None  # noqa: N815
    nome: str | None = None
    tipo: str | None = None


class Uf(_Dto):
    sigla: str | None = None


class Municipio(_Dto):
    codigoIBGE: str | None = None  # noqa: N815
    uf: Uf | None = None


class Orgao(_Dto):
    codigoSIAFI: str | None = None  # noqa: N815
    nome: str | None = None


class Ug(_Dto):
    codigo: str | None = None
    nome: str | None = None


class Funcao(_Dto):
    descricaoFuncao: str | None = None  # noqa: N815


class Subfuncao(_Dto):
    descricaoSubfuncap: str | None = None  # noqa: N815 — grafia do contrato oficial
    funcao: Funcao | None = None


class TipoInstrumento(_Dto):
    descricao: str | None = None


class ConvenioDTO(_Dto):
    id: int
    dataReferencia: str | None = None  # noqa: N815
    dataInicioVigencia: str | None = None  # noqa: N815
    dataFinalVigencia: str | None = None  # noqa: N815
    dataPublicacao: str | None = None  # noqa: N815
    dataUltimaLiberacao: str | None = None  # noqa: N815
    dataConclusao: str | None = None  # noqa: N815
    dimConvenio: Dim | None = None  # noqa: N815
    situacao: str | None = None
    convenente: Pessoa | None = None
    municipioConvenente: Municipio | None = None  # noqa: N815
    orgao: Orgao | None = None
    unidadeGestora: Ug | None = None  # noqa: N815
    subfuncao: Subfuncao | None = None
    tipoInstrumento: TipoInstrumento | None = None  # noqa: N815
    valor: Decimal | None = None
    valorLiberado: Decimal | None = None  # noqa: N815
    valorContrapartida: Decimal | None = None  # noqa: N815
    valorDaUltimaLiberacao: Decimal | None = None  # noqa: N815
    numeroProcesso: str | None = None  # noqa: N815


def _dinheiro(valor: Decimal | None) -> Decimal | None:
    return None if valor is None else valor.quantize(_CENTAVOS)


def _documento(pessoa: Pessoa | None) -> str | None:
    """Só CNPJ (14 dígitos) é armazenado. CPF — inclusive mascarado pela fonte, como
    "***.123.456-**" — nunca é guardado nem parcialmente (minimização, LGPD)."""
    if pessoa is None or not pessoa.cnpjFormatado:
        return None
    digitos = "".join(ch for ch in pessoa.cnpjFormatado if ch.isdigit())
    return digitos if len(digitos) == 14 else None


def _municipio_valido(conn: Any, codigo: str | None) -> str | None:
    if not codigo or not codigo.isdigit() or len(codigo) != 7:
        return None
    existe = conn.execute(
        text("SELECT 1 FROM public_data.municipalities WHERE code_ibge = :c"), {"c": codigo}
    ).first()
    return codigo if existe else None


def sincronizar_convenios(
    engine: Engine,
    client: SourceClient,
    *,
    codigo_ibge: str,
    job_id: uuid.UUID | None = None,
    triggered_by: uuid.UUID | None = None,
    heartbeat: Callable[[], None] = lambda: None,
) -> core.Contagem:
    if not (codigo_ibge.isdigit() and len(codigo_ibge) == 7):
        raise RespostaInvalida("código IBGE inválido")
    with engine.connect() as conn:
        fonte = core.get_fonte(conn, SOURCE_CODE)
    contagem = core.Contagem()
    run_id = core.start_run(engine, fonte, "convenios", job_id=job_id, triggered_by=triggered_by)
    try:
        itens = _paginas(client, "/convenios", {"codigoIBGE": codigo_ibge})
        for item in itens:
            dto = _validar(item, ConvenioDTO, "convênio")
            with engine.begin() as conn:
                record_id, outcome = core.upsert_record(
                    conn,
                    source_id=fonte.id,
                    dataset="convenios",
                    external_key=str(dto.id),
                    payload=dto.model_dump(mode="json"),
                    fetched_at=datetime.now(UTC),
                    run_id=run_id,
                )
                contagem.registrar(outcome)
                mun = dto.municipioConvenente
                conn.execute(
                    text(
                        """
                        INSERT INTO public_data.agreements (id, source_id, external_id, number,
                            object, situation, instrument_type, grantee_document, grantee_name,
                            grantee_type, municipality_code, state_acronym, organ_code,
                            organ_name, ug_code, ug_name, function_name, subfunction_name,
                            process_number, reference_date, publication_date, validity_start,
                            validity_end, last_release_date, conclusion_date, total_amount,
                            released_amount, counterpart_amount, last_release_amount,
                            source_record_id, updated_at)
                        VALUES (:id, :src, :ext, :num, :obj, :sit, :tipo, :doc, :nome, :tconv,
                            :mun, :uf, :org, :orgn, :ug, :ugn, :fun, :sub, :proc, :dref, :dpub,
                            :dini, :dfim, :dlib, :dconc, :vtot, :vlib, :vcp, :vult, :rec, now())
                        ON CONFLICT (source_id, external_id) DO UPDATE SET
                            number = EXCLUDED.number, object = EXCLUDED.object,
                            situation = EXCLUDED.situation,
                            instrument_type = EXCLUDED.instrument_type,
                            grantee_document = EXCLUDED.grantee_document,
                            grantee_name = EXCLUDED.grantee_name,
                            grantee_type = EXCLUDED.grantee_type,
                            municipality_code = EXCLUDED.municipality_code,
                            state_acronym = EXCLUDED.state_acronym,
                            organ_code = EXCLUDED.organ_code, organ_name = EXCLUDED.organ_name,
                            ug_code = EXCLUDED.ug_code, ug_name = EXCLUDED.ug_name,
                            function_name = EXCLUDED.function_name,
                            subfunction_name = EXCLUDED.subfunction_name,
                            process_number = EXCLUDED.process_number,
                            reference_date = EXCLUDED.reference_date,
                            publication_date = EXCLUDED.publication_date,
                            validity_start = EXCLUDED.validity_start,
                            validity_end = EXCLUDED.validity_end,
                            last_release_date = EXCLUDED.last_release_date,
                            conclusion_date = EXCLUDED.conclusion_date,
                            total_amount = EXCLUDED.total_amount,
                            released_amount = EXCLUDED.released_amount,
                            counterpart_amount = EXCLUDED.counterpart_amount,
                            last_release_amount = EXCLUDED.last_release_amount,
                            source_record_id = EXCLUDED.source_record_id, updated_at = now()
                        """
                    ),
                    {
                        "id": uuid.uuid7(),
                        "src": fonte.id,
                        "ext": str(dto.id),
                        "num": dto.dimConvenio.numero if dto.dimConvenio else None,
                        "obj": dto.dimConvenio.objeto if dto.dimConvenio else None,
                        "sit": dto.situacao,
                        "tipo": dto.tipoInstrumento.descricao if dto.tipoInstrumento else None,
                        "doc": _documento(dto.convenente),
                        "nome": dto.convenente.nome if dto.convenente else None,
                        "tconv": dto.convenente.tipo if dto.convenente else None,
                        "mun": _municipio_valido(conn, mun.codigoIBGE if mun else None),
                        "uf": mun.uf.sigla if mun and mun.uf else None,
                        "org": dto.orgao.codigoSIAFI if dto.orgao else None,
                        "orgn": dto.orgao.nome if dto.orgao else None,
                        "ug": dto.unidadeGestora.codigo if dto.unidadeGestora else None,
                        "ugn": dto.unidadeGestora.nome if dto.unidadeGestora else None,
                        "fun": dto.subfuncao.funcao.descricaoFuncao
                        if dto.subfuncao and dto.subfuncao.funcao
                        else None,
                        "sub": dto.subfuncao.descricaoSubfuncap if dto.subfuncao else None,
                        "proc": dto.numeroProcesso,
                        "dref": parse_data(dto.dataReferencia),
                        "dpub": parse_data(dto.dataPublicacao),
                        "dini": parse_data(dto.dataInicioVigencia),
                        "dfim": parse_data(dto.dataFinalVigencia),
                        "dlib": parse_data(dto.dataUltimaLiberacao),
                        "dconc": parse_data(dto.dataConclusao),
                        "vtot": _dinheiro(dto.valor),
                        "vlib": _dinheiro(dto.valorLiberado),
                        "vcp": _dinheiro(dto.valorContrapartida),
                        "vult": _dinheiro(dto.valorDaUltimaLiberacao),
                        "rec": record_id,
                    },
                )
            heartbeat()
    except Exception as exc:
        core.finish_run(engine, run_id, "falha", contagem, f"{type(exc).__name__}: {exc}")
        raise
    core.finish_run(engine, run_id, "sucesso", contagem)
    return contagem
