"""Conector CGU — API do Portal da Transparência (contrato: docs/integrations/cgu.md).

Estado: contrato documental validado pelo OpenAPI oficial; SEM validação real até existir chave
nova (P2). A fonte permanece `nao_verificado` no catálogo e não sincroniza automaticamente.

Formatos textuais não especificados pelo contrato (valores, datas, fase) são interpretados por
parsers ESTRITOS: formatos ambíguos geram RespostaInvalida em vez de suposição (P15).
"""

import re
import unicodedata
import uuid
from collections.abc import Callable
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import Connection, Engine, text

from virtusgov.documentos import extrair_cnpj
from virtusgov.ingestion import core
from virtusgov.ingestion.http import ErroFonte, RespostaInvalida, SourceClient

SOURCE_CODE = "cgu.api"
JOB_TYPE = "cgu.emendas.sincronizar"
ALLOWED_HOSTS = frozenset({"api.portaldatransparencia.gov.br"})
API_KEY_HEADER = "chave-api-dados"
MAX_PAGINAS = 500
LINK_PAGAMENTO = "https://portaldatransparencia.gov.br/despesas/pagamento/{codigo}"

Fase = Literal["empenho", "liquidacao", "pagamento"]

_BR_MILHAR = re.compile(r"^-?\d{1,3}(\.\d{3})+,\d{1,2}$")
_BR_SIMPLES = re.compile(r"^-?\d+,\d{1,2}$")
_PONTO_DECIMAL = re.compile(r"^-?\d+\.\d{2}$")
_INTEIRO = re.compile(r"^-?\d+$")
_DATA_BR = re.compile(r"^(\d{2})/(\d{2})/(\d{4})$")
_DATA_ISO = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
_CODIGO_DOC = re.compile(r"^[0-9A-Z]{10,40}$")
_CENTAVOS = Decimal("0.01")


# ------------------------------------------------------------------ parsers estritos


def parse_valor(bruto: str | None) -> Decimal | None:
    """Converte valor textual para Decimal com 2 casas. Ausente → None (nunca zero)."""
    if bruto is None:
        return None
    s = bruto.strip().removeprefix("R$").strip()
    if s in {"", "-"}:
        return None
    if _BR_MILHAR.match(s) or _BR_SIMPLES.match(s):
        normalizado = s.replace(".", "").replace(",", ".")
    elif _PONTO_DECIMAL.match(s) or _INTEIRO.match(s):
        normalizado = s
    else:
        raise RespostaInvalida(f"valor monetário em formato ambíguo ou desconhecido: {s[:20]!r}")
    try:
        return Decimal(normalizado).quantize(_CENTAVOS)
    except InvalidOperation as exc:
        raise RespostaInvalida("valor monetário inválido") from exc


def parse_data(bruto: str | None) -> date | None:
    if bruto is None or not bruto.strip():
        return None
    s = bruto.strip()
    try:
        if m := _DATA_BR.match(s):
            return date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
        if m := _DATA_ISO.match(s):
            return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError as exc:
        raise RespostaInvalida(f"data inexistente: {s!r}") from exc
    raise RespostaInvalida(f"data em formato desconhecido: {s[:20]!r}")


def _sem_acento(valor: str) -> str:
    return unicodedata.normalize("NFKD", valor).encode("ascii", "ignore").decode().lower().strip()


def parse_fase(bruto: str | None) -> Fase:
    mapa: dict[str, Fase] = {
        "1": "empenho",
        "empenho": "empenho",
        "2": "liquidacao",
        "liquidacao": "liquidacao",
        "3": "pagamento",
        "pagamento": "pagamento",
    }
    fase = mapa.get(_sem_acento(bruto or ""))
    if fase is None:
        raise RespostaInvalida(f"fase de despesa desconhecida: {(bruto or '')[:20]!r}")
    return fase


def parse_codigo_documento(bruto: str) -> str:
    codigo = bruto.strip().upper()
    if not _CODIGO_DOC.match(codigo):
        raise RespostaInvalida("código de documento fora do formato esperado")
    return codigo


def link_oficial(fase: str, codigo: str) -> str | None:
    """Link oficial apenas no padrão observado (pagamento, FONTES.md); demais fases: None."""
    return LINK_PAGAMENTO.format(codigo=codigo) if fase == "pagamento" else None


# ------------------------------------------------------------------ DTOs (OpenAPI v3)


class _Dto(BaseModel):
    model_config = ConfigDict(extra="allow", frozen=True)


class ConsultaEmendasDTO(_Dto):
    codigoEmenda: Annotated[str, Field(min_length=1, max_length=40)]  # noqa: N815
    ano: Annotated[int, Field(ge=1990, le=2100)]
    tipoEmenda: str | None = None  # noqa: N815
    autor: str | None = None
    nomeAutor: str | None = None  # noqa: N815
    numeroEmenda: str | None = None  # noqa: N815
    localidadeDoGasto: str | None = None  # noqa: N815
    funcao: str | None = None
    subfuncao: str | None = None
    valorEmpenhado: str | None = None  # noqa: N815
    valorLiquidado: str | None = None  # noqa: N815
    valorPago: str | None = None  # noqa: N815
    valorRestoInscrito: str | None = None  # noqa: N815
    valorRestoCancelado: str | None = None  # noqa: N815
    valorRestoPago: str | None = None  # noqa: N815


class DocumentoRelacionadoEmendaDTO(_Dto):
    id: int | None = None
    data: str | None = None
    fase: str | None = None
    codigoDocumento: str  # noqa: N815
    codigoDocumentoResumido: str | None = None  # noqa: N815
    especieTipo: str | None = None  # noqa: N815
    tipoEmenda: str | None = None  # noqa: N815


class DespesasPorDocumentoDTO(_Dto):
    data: str | None = None
    documento: str
    documentoResumido: str | None = None  # noqa: N815
    observacao: str | None = None
    funcao: str | None = None
    subfuncao: str | None = None
    programa: str | None = None
    acao: str | None = None
    fase: str | None = None
    codigoFavorecido: str | None = None  # noqa: N815
    nomeFavorecido: str | None = None  # noqa: N815
    ufFavorecido: str | None = None  # noqa: N815
    valor: str | None = None
    codigoUg: str | None = None  # noqa: N815
    ug: str | None = None
    codigoOrgao: str | None = None  # noqa: N815
    orgao: str | None = None
    elemento: str | None = None
    modalidade: str | None = None
    numeroProcesso: str | None = None  # noqa: N815
    planoOrcamentario: str | None = None  # noqa: N815
    autor: str | None = None
    favorecidoIntermediario: bool | None = None  # noqa: N815


def _validar[T: BaseModel](data: object, modelo: type[T], contexto: str) -> T:
    try:
        return modelo.model_validate(data)
    except ValidationError as exc:
        raise RespostaInvalida(
            f"{contexto}: esquema divergente do contrato ({exc.error_count()} erros)"
        ) from exc


def _lista[T: BaseModel](data: object, modelo: type[T], contexto: str) -> list[T]:
    if not isinstance(data, list):
        raise RespostaInvalida(f"{contexto}: esperado um array")
    return [_validar(item, modelo, contexto) for item in data]


# ------------------------------------------------------------------ cliente


def build_client(fonte: core.Fonte, api_key: str | None, **kwargs: Any) -> SourceClient:
    if not api_key:
        raise ErroFonte("CGU_API_KEY não configurada no worker (P2)")
    if not fonte.base_url:
        raise core.FonteNaoAtiva("fonte CGU sem base_url")
    return SourceClient(
        base_url=fonte.base_url,
        allowed_hosts=ALLOWED_HOSTS,
        min_interval_seconds=fonte.min_interval_ms / 1000,
        headers={API_KEY_HEADER: api_key},
        **kwargs,
    )


def _paginas(client: SourceClient, caminho: str, params: dict[str, Any]) -> list[Any]:
    """Percorre `pagina` = 1, 2, … até uma página vazia (hipótese a confirmar — P15)."""
    itens: list[Any] = []
    for pagina in range(1, MAX_PAGINAS + 1):
        lote = client.get_json(caminho, params={**params, "pagina": pagina})
        if not isinstance(lote, list):
            raise RespostaInvalida(f"{caminho}: esperado um array")
        if not lote:
            return itens
        itens.extend(lote)
    raise RespostaInvalida(f"{caminho}: limite de {MAX_PAGINAS} páginas atingido")


# ------------------------------------------------------------------ gravação


def _gravar_emenda(
    conn: Connection,
    fonte: core.Fonte,
    dto: ConsultaEmendasDTO,
    run_id: uuid.UUID,
    contagem: core.Contagem,
) -> uuid.UUID:
    record_id, outcome = core.upsert_record(
        conn,
        source_id=fonte.id,
        dataset="emendas",
        external_key=f"{dto.ano}:{dto.codigoEmenda}",
        payload=dto.model_dump(),
        fetched_at=datetime.now(UTC),
        run_id=run_id,
    )
    contagem.registrar(outcome)
    row = conn.execute(
        text(
            """
            INSERT INTO public_data.amendments
                (id, year, code, number, type, author, author_name, spending_locality,
                 function_name, subfunction_name, committed_amount, liquidated_amount,
                 paid_amount, rp_registered_amount, rp_cancelled_amount, rp_paid_amount,
                 source_record_id, updated_at)
            VALUES (:id, :ano, :cod, :num, :tipo, :autor, :nome, :loc, :fun, :sub,
                    :emp, :liq, :pag, :rpi, :rpc, :rpp, :src, now())
            ON CONFLICT (year, code) DO UPDATE SET
                number = EXCLUDED.number, type = EXCLUDED.type, author = EXCLUDED.author,
                author_name = EXCLUDED.author_name, spending_locality = EXCLUDED.spending_locality,
                function_name = EXCLUDED.function_name,
                subfunction_name = EXCLUDED.subfunction_name,
                committed_amount = EXCLUDED.committed_amount,
                liquidated_amount = EXCLUDED.liquidated_amount,
                paid_amount = EXCLUDED.paid_amount,
                rp_registered_amount = EXCLUDED.rp_registered_amount,
                rp_cancelled_amount = EXCLUDED.rp_cancelled_amount,
                rp_paid_amount = EXCLUDED.rp_paid_amount,
                source_record_id = EXCLUDED.source_record_id, updated_at = now()
            RETURNING id
            """
        ),
        {
            "id": uuid.uuid7(),
            "ano": dto.ano,
            "cod": dto.codigoEmenda,
            "num": dto.numeroEmenda,
            "tipo": dto.tipoEmenda,
            "autor": dto.autor,
            "nome": dto.nomeAutor,
            "loc": dto.localidadeDoGasto,
            "fun": dto.funcao,
            "sub": dto.subfuncao,
            "emp": parse_valor(dto.valorEmpenhado),
            "liq": parse_valor(dto.valorLiquidado),
            "pag": parse_valor(dto.valorPago),
            "rpi": parse_valor(dto.valorRestoInscrito),
            "rpc": parse_valor(dto.valorRestoCancelado),
            "rpp": parse_valor(dto.valorRestoPago),
            "src": record_id,
        },
    ).scalar_one()
    return uuid.UUID(str(row))


def _gravar_vinculo(
    conn: Connection,
    fonte: core.Fonte,
    amendment_id: uuid.UUID,
    emenda_chave: str,
    dto: DocumentoRelacionadoEmendaDTO,
    run_id: uuid.UUID,
    contagem: core.Contagem,
) -> str:
    codigo = parse_codigo_documento(dto.codigoDocumento)
    record_id, outcome = core.upsert_record(
        conn,
        source_id=fonte.id,
        dataset="emendas.documentos",
        external_key=f"{emenda_chave}:{codigo}",
        payload=dto.model_dump(),
        fetched_at=datetime.now(UTC),
        run_id=run_id,
    )
    contagem.registrar(outcome)
    conn.execute(
        text(
            """
            INSERT INTO public_data.amendment_documents
                (amendment_id, document_code, phase, issue_date, species, source_record_id)
            VALUES (:a, :d, :f, :dt, :esp, :src)
            ON CONFLICT (amendment_id, document_code) DO UPDATE SET
                phase = EXCLUDED.phase, issue_date = EXCLUDED.issue_date,
                species = EXCLUDED.species, source_record_id = EXCLUDED.source_record_id
            """
        ),
        {
            "a": amendment_id,
            "d": codigo,
            "f": parse_fase(dto.fase) if dto.fase else None,
            "dt": parse_data(dto.data),
            "esp": dto.especieTipo,
            "src": record_id,
        },
    )
    return codigo


def _gravar_documento(
    conn: Connection,
    fonte: core.Fonte,
    dto: DespesasPorDocumentoDTO,
    run_id: uuid.UUID,
    contagem: core.Contagem,
) -> None:
    codigo = parse_codigo_documento(dto.documento)
    record_id, outcome = core.upsert_record(
        conn,
        source_id=fonte.id,
        dataset="despesas.documentos",
        external_key=codigo,
        payload=dto.model_dump(),
        fetched_at=datetime.now(UTC),
        run_id=run_id,
    )
    contagem.registrar(outcome)
    cnpj_favorecido = extrair_cnpj(dto.codigoFavorecido)
    favorecido = cnpj_favorecido or (
        re.sub(r"\D", "", dto.codigoFavorecido or "") or dto.codigoFavorecido
    )
    conn.execute(
        text(
            """
            INSERT INTO public_data.financial_documents
                (document_code, short_code, phase, issue_date, amount, favored_code,
                 favored_name, favored_uf, intermediary, action, function_name,
                 subfunction_name, program, ug_code, ug_name, organ_code, organ_name, element,
                 modality, process_number, budget_plan, author, observation, source_record_id,
                 updated_at)
            VALUES (:cod, :res, :fase, :data, :valor, :fav, :favn, :favuf, :inter, :acao, :fun,
                    :sub, :prog, :ug, :ugn, :org, :orgn, :elem, :mod, :proc, :plano, :autor,
                    :obs, :src, now())
            ON CONFLICT (document_code) DO UPDATE SET
                short_code = EXCLUDED.short_code, phase = EXCLUDED.phase,
                issue_date = EXCLUDED.issue_date, amount = EXCLUDED.amount,
                favored_code = EXCLUDED.favored_code, favored_name = EXCLUDED.favored_name,
                favored_uf = EXCLUDED.favored_uf, intermediary = EXCLUDED.intermediary,
                action = EXCLUDED.action, function_name = EXCLUDED.function_name,
                subfunction_name = EXCLUDED.subfunction_name, program = EXCLUDED.program,
                ug_code = EXCLUDED.ug_code, ug_name = EXCLUDED.ug_name,
                organ_code = EXCLUDED.organ_code, organ_name = EXCLUDED.organ_name,
                element = EXCLUDED.element, modality = EXCLUDED.modality,
                process_number = EXCLUDED.process_number, budget_plan = EXCLUDED.budget_plan,
                author = EXCLUDED.author, observation = EXCLUDED.observation,
                source_record_id = EXCLUDED.source_record_id, updated_at = now()
            """
        ),
        {
            "cod": codigo,
            "res": dto.documentoResumido,
            "fase": parse_fase(dto.fase),
            "data": parse_data(dto.data),
            "valor": parse_valor(dto.valor),
            "fav": favorecido,
            "favn": dto.nomeFavorecido,
            "favuf": dto.ufFavorecido,
            "inter": dto.favorecidoIntermediario,
            "acao": dto.acao,
            "fun": dto.funcao,
            "sub": dto.subfuncao,
            "prog": dto.programa,
            "ug": dto.codigoUg,
            "ugn": dto.ug,
            "org": dto.codigoOrgao,
            "orgn": dto.orgao,
            "elem": dto.elemento,
            "mod": dto.modalidade,
            "proc": dto.numeroProcesso,
            "plano": dto.planoOrcamentario,
            "autor": dto.autor,
            "obs": dto.observacao,
            "src": record_id,
        },
    )
    if cnpj_favorecido and dto.nomeFavorecido:
        conn.execute(
            text(
                """
                INSERT INTO public_data.beneficiaries (cnpj, name, source_record_id)
                VALUES (:c, :n, :src) ON CONFLICT (cnpj) DO NOTHING
                """
            ),
            {"c": favorecido, "n": dto.nomeFavorecido, "src": record_id},
        )
        conn.execute(
            text(
                """
                INSERT INTO public_data.beneficiary_aliases (cnpj, name, source_record_id)
                VALUES (:c, :n, :src) ON CONFLICT DO NOTHING
                """
            ),
            {"c": favorecido, "n": dto.nomeFavorecido, "src": record_id},
        )


# ------------------------------------------------------------------ sincronização


def sincronizar_emendas(
    engine: Engine,
    client: SourceClient,
    *,
    ano: int,
    codigo_emenda: str | None = None,
    job_id: uuid.UUID | None = None,
    triggered_by: uuid.UUID | None = None,
    heartbeat: Callable[[], None] = lambda: None,
    exigir_fonte_ativa: bool = True,
) -> core.Contagem:
    """Emendas do ano (opcionalmente uma), seus documentos e o detalhe de cada documento."""
    with engine.connect() as conn:
        fonte = core.get_fonte(conn, SOURCE_CODE, exigir_ativa=exigir_fonte_ativa)
    contagem = core.Contagem()
    run_id = core.start_run(engine, fonte, "emendas", job_id=job_id, triggered_by=triggered_by)
    try:
        params: dict[str, Any] = {"ano": ano}
        if codigo_emenda:
            params["codigoEmenda"] = codigo_emenda
        emendas = _lista(_paginas(client, "/emendas", params), ConsultaEmendasDTO, "emendas")
        documentos: set[str] = set()
        for emenda in emendas:
            with engine.begin() as conn:
                amendment_id = _gravar_emenda(conn, fonte, emenda, run_id, contagem)
            vinculos = _lista(
                _paginas(client, f"/emendas/documentos/{emenda.codigoEmenda}", {}),
                DocumentoRelacionadoEmendaDTO,
                "documentos da emenda",
            )
            with engine.begin() as conn:
                for vinculo in vinculos:
                    documentos.add(
                        _gravar_vinculo(
                            conn,
                            fonte,
                            amendment_id,
                            f"{emenda.ano}:{emenda.codigoEmenda}",
                            vinculo,
                            run_id,
                            contagem,
                        )
                    )
            heartbeat()
        for codigo in sorted(documentos):  # cada documento uma única vez (dedupe entre fases)
            detalhe = _validar(
                client.get_json(f"/despesas/documentos/{codigo}"),
                DespesasPorDocumentoDTO,
                "documento",
            )
            with engine.begin() as conn:
                _gravar_documento(conn, fonte, detalhe, run_id, contagem)
            heartbeat()
    except Exception as exc:
        core.finish_run(engine, run_id, "falha", contagem, f"{type(exc).__name__}: {exc}")
        raise
    core.finish_run(engine, run_id, "sucesso", contagem)
    return contagem
