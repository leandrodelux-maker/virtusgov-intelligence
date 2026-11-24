"""Conector PNCP (contrato: docs/integrations/pncp.md).

- Modalidades: tabela de domínio lida da própria fonte (`/pncp/v1/modalidades`), nunca fixada.
- Contratações: `/consulta/v1/contratacoes/publicacao` por recorte (município IBGE + período
  yyyyMMdd + modalidade), paginado (`paginasRestantes`); HTTP 204 = sem resultados.
- Itens: `/pncp/v1/orgaos/{cnpj}/compras/{ano}/{sequencial}/itens`.
Valores chegam como número JSON → Decimal (cliente HTTP). Orçamento sigiloso → sem valor.
"""

import re
import unicodedata
import uuid
from collections.abc import Callable
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict
from sqlalchemy import Connection, Engine, text

from virtusgov.documentos import extrair_cnpj
from virtusgov.ingestion import core
from virtusgov.ingestion.http import RespostaInvalida, SourceClient

SOURCE_CODE = "pncp.consulta"
JOB_TYPE = "pncp.contratacoes.sincronizar"
ALLOWED_HOSTS = frozenset({"pncp.gov.br"})
TAMANHO_PAGINA = 50
MAX_PAGINAS = 200

# Normalização de unidades: equivalências explícitas e conservadoras (o original é preservado).
_UNIDADES = {
    "un": "unidade",
    "und": "unidade",
    "unid": "unidade",
    "unidade": "unidade",
    "unidades": "unidade",
    "cx": "caixa",
    "caixa": "caixa",
    "pct": "pacote",
    "pacote": "pacote",
    "kg": "kg",
    "quilograma": "kg",
    "quilo": "kg",
    "g": "g",
    "grama": "g",
    "l": "litro",
    "lt": "litro",
    "litro": "litro",
    "litros": "litro",
    "ml": "ml",
    "m": "metro",
    "metro": "metro",
    "m2": "m2",
    "m²": "m2",
    "m3": "m3",
    "m³": "m3",
    "h": "hora",
    "hora": "hora",
    "horas": "hora",
    "mes": "mes",
    "mês": "mes",
    "meses": "mes",
    "sv": "servico",
    "serv": "servico",
    "servico": "servico",
    "serviço": "servico",
    "fr": "frasco",
    "frasco": "frasco",
    "amp": "ampola",
    "ampola": "ampola",
    "cp": "comprimido",
    "comp": "comprimido",
    "comprimido": "comprimido",
}


def normalizar_texto(valor: str) -> str:
    ascii_only = unicodedata.normalize("NFKD", valor).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", ascii_only.lower())).strip()


def normalizar_unidade(valor: str | None) -> str | None:
    if not valor or not valor.strip():
        return None
    chave = valor.strip().lower().rstrip(".")
    return _UNIDADES.get(chave) or _UNIDADES.get(normalizar_texto(chave)) or normalizar_texto(chave)


class _Dto(BaseModel):
    model_config = ConfigDict(extra="allow", frozen=True)


class Modalidade(_Dto):
    id: int
    nome: str
    descricao: str | None = None
    statusAtivo: bool = True  # noqa: N815


class Orgao(_Dto):
    cnpj: str
    razaoSocial: str | None = None  # noqa: N815


class Unidade(_Dto):
    codigoIbge: str | None = None  # noqa: N815
    ufSigla: str | None = None  # noqa: N815
    codigoUnidade: str | None = None  # noqa: N815
    nomeUnidade: str | None = None  # noqa: N815


class Contratacao(_Dto):
    numeroControlePNCP: str  # noqa: N815
    anoCompra: int  # noqa: N815
    sequencialCompra: int  # noqa: N815
    numeroCompra: str | None = None  # noqa: N815
    processo: str | None = None
    orgaoEntidade: Orgao  # noqa: N815
    unidadeOrgao: Unidade | None = None  # noqa: N815
    modalidadeId: int | None = None  # noqa: N815
    modoDisputaNome: str | None = None  # noqa: N815
    situacaoCompraNome: str | None = None  # noqa: N815
    objetoCompra: str | None = None  # noqa: N815
    amparoLegal: dict[str, Any] | None = None  # noqa: N815
    valorTotalEstimado: Decimal | None = None  # noqa: N815
    valorTotalHomologado: Decimal | None = None  # noqa: N815
    emendaParlamentar: Any = None  # noqa: N815
    dataPublicacaoPncp: datetime | None = None  # noqa: N815
    dataAtualizacao: datetime | None = None  # noqa: N815


class Item(_Dto):
    numeroItem: int  # noqa: N815
    descricao: str
    materialOuServicoNome: str | None = None  # noqa: N815
    unidadeMedida: str | None = None  # noqa: N815
    quantidade: Decimal | None = None
    valorUnitarioEstimado: Decimal | None = None  # noqa: N815
    valorTotal: Decimal | None = None  # noqa: N815
    orcamentoSigiloso: bool | None = None  # noqa: N815
    itemCategoriaNome: str | None = None  # noqa: N815
    ncmNbsCodigo: str | None = None  # noqa: N815
    situacaoCompraItemNome: str | None = None  # noqa: N815


def build_client(fonte: core.Fonte, **kwargs: Any) -> SourceClient:
    if not fonte.base_url:
        raise core.FonteNaoAtiva("fonte PNCP sem base_url")
    return SourceClient(
        base_url=fonte.base_url,
        allowed_hosts=ALLOWED_HOSTS,
        min_interval_seconds=fonte.min_interval_ms / 1000,
        **kwargs,
    )


def _q(valor: Decimal | None, casas: str) -> Decimal | None:
    return None if valor is None else valor.quantize(Decimal(casas))


def sincronizar_modalidades(
    engine: Engine,
    client: SourceClient,
    fonte: core.Fonte,
    run_id: uuid.UUID,
    contagem: core.Contagem,
) -> list[Modalidade]:
    bruto = client.get_json("/pncp/v1/modalidades")
    if not isinstance(bruto, list) or not bruto:
        raise RespostaInvalida("modalidades: resposta vazia ou fora do contrato")
    modalidades = [Modalidade.model_validate(m) for m in bruto]
    with engine.begin() as conn:
        for m in modalidades:
            rec, outcome = core.upsert_record(
                conn,
                source_id=fonte.id,
                dataset="modalidades",
                external_key=str(m.id),
                payload=m.model_dump(mode="json"),
                fetched_at=datetime.now(UTC),
                run_id=run_id,
            )
            contagem.registrar(outcome)
            conn.execute(
                text(
                    """
                INSERT INTO public_data.procurement_modalities
                    (id, name, description, active, source_record_id, updated_at)
                VALUES (:id, :n, :d, :a, :r, now())
                ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name,
                    description = EXCLUDED.description, active = EXCLUDED.active,
                    source_record_id = EXCLUDED.source_record_id, updated_at = now()
                """
                ),
                {"id": m.id, "n": m.nome.strip(), "d": m.descricao, "a": m.statusAtivo, "r": rec},
            )
    return modalidades


def _cnpj_orgao(c: Contratacao) -> str:
    cnpj = extrair_cnpj(c.orgaoEntidade.cnpj)
    if cnpj is None:
        raise RespostaInvalida("contratação sem CNPJ válido do órgão")
    return cnpj


def _gravar_contratacao(
    conn: Connection, fonte: core.Fonte, c: Contratacao, run_id: uuid.UUID, contagem: core.Contagem
) -> None:
    rec, outcome = core.upsert_record(
        conn,
        source_id=fonte.id,
        dataset="contratacoes",
        external_key=c.numeroControlePNCP,
        payload=c.model_dump(mode="json"),
        fetched_at=datetime.now(UTC),
        run_id=run_id,
    )
    contagem.registrar(outcome)
    unidade = c.unidadeOrgao
    mun = unidade.codigoIbge if unidade and unidade.codigoIbge else None
    if (
        mun
        and not conn.execute(
            text("SELECT 1 FROM public_data.municipalities WHERE code_ibge = :c"), {"c": mun}
        ).first()
    ):
        mun = None
    conn.execute(
        text(
            """
        INSERT INTO public_data.procurement_notices (control_number, year, sequential, number,
            process, organ_cnpj, organ_name, unit_code, unit_name, municipality_code,
            state_acronym, modality_id, dispute_mode, situation, object, legal_basis,
            estimated_total, homologated_total, has_amendment, published_at, source_updated_at,
            source_record_id, updated_at)
        VALUES (:ctl, :ano, :seq, :num, :proc, :cnpj, :orgn, :uc, :un, :mun, :uf, :mod, :disp,
                :sit, :obj, :amp, :est, :hom, :emd, :pub, :atu, :rec, now())
        ON CONFLICT (control_number) DO UPDATE SET number = EXCLUDED.number,
            process = EXCLUDED.process, organ_name = EXCLUDED.organ_name,
            unit_code = EXCLUDED.unit_code, unit_name = EXCLUDED.unit_name,
            municipality_code = EXCLUDED.municipality_code,
            state_acronym = EXCLUDED.state_acronym, modality_id = EXCLUDED.modality_id,
            dispute_mode = EXCLUDED.dispute_mode, situation = EXCLUDED.situation,
            object = EXCLUDED.object, legal_basis = EXCLUDED.legal_basis,
            estimated_total = EXCLUDED.estimated_total,
            homologated_total = EXCLUDED.homologated_total,
            has_amendment = EXCLUDED.has_amendment, published_at = EXCLUDED.published_at,
            source_updated_at = EXCLUDED.source_updated_at,
            source_record_id = EXCLUDED.source_record_id, updated_at = now()
        """
        ),
        {
            "ctl": c.numeroControlePNCP,
            "ano": c.anoCompra,
            "seq": c.sequencialCompra,
            "num": c.numeroCompra,
            "proc": c.processo,
            "cnpj": _cnpj_orgao(c),
            "orgn": c.orgaoEntidade.razaoSocial,
            "uc": unidade.codigoUnidade if unidade else None,
            "un": unidade.nomeUnidade if unidade else None,
            "mun": mun,
            "uf": unidade.ufSigla if unidade else None,
            "mod": c.modalidadeId,
            "disp": c.modoDisputaNome,
            "sit": c.situacaoCompraNome,
            "obj": c.objetoCompra,
            "amp": (c.amparoLegal or {}).get("nome"),
            "est": _q(c.valorTotalEstimado, "0.01"),
            "hom": _q(c.valorTotalHomologado, "0.01"),
            "emd": bool(c.emendaParlamentar) if c.emendaParlamentar is not None else None,
            "pub": c.dataPublicacaoPncp,
            "atu": c.dataAtualizacao,
            "rec": rec,
        },
    )


def _gravar_itens(
    conn: Connection,
    fonte: core.Fonte,
    c: Contratacao,
    itens: list[Item],
    run_id: uuid.UUID,
    contagem: core.Contagem,
) -> None:
    for it in itens:
        rec, outcome = core.upsert_record(
            conn,
            source_id=fonte.id,
            dataset="itens",
            external_key=f"{c.numeroControlePNCP}#{it.numeroItem}",
            payload=it.model_dump(mode="json"),
            fetched_at=datetime.now(UTC),
            run_id=run_id,
        )
        contagem.registrar(outcome)
        sigiloso = bool(it.orcamentoSigiloso)
        conn.execute(
            text(
                """
            INSERT INTO public_data.procurement_items (control_number, item_number, description,
                description_normalized, material_or_service, unit, unit_normalized, quantity,
                unit_price, total_price, confidential, category, ncm_code, situation,
                source_record_id, updated_at)
            VALUES (:ctl, :n, :d, :dn, :ms, :u, :un, :q, :pu, :pt, :sig, :cat, :ncm, :sit, :rec,
                    now())
            ON CONFLICT (control_number, item_number) DO UPDATE SET
                description = EXCLUDED.description,
                description_normalized = EXCLUDED.description_normalized,
                material_or_service = EXCLUDED.material_or_service, unit = EXCLUDED.unit,
                unit_normalized = EXCLUDED.unit_normalized, quantity = EXCLUDED.quantity,
                unit_price = EXCLUDED.unit_price, total_price = EXCLUDED.total_price,
                confidential = EXCLUDED.confidential, category = EXCLUDED.category,
                ncm_code = EXCLUDED.ncm_code, situation = EXCLUDED.situation,
                source_record_id = EXCLUDED.source_record_id, updated_at = now()
            """
            ),
            {
                "ctl": c.numeroControlePNCP,
                "n": it.numeroItem,
                "d": it.descricao,
                "dn": normalizar_texto(it.descricao),
                "ms": it.materialOuServicoNome,
                "u": it.unidadeMedida,
                "un": normalizar_unidade(it.unidadeMedida),
                "q": _q(it.quantidade, "0.0001"),
                "pu": None if sigiloso else _q(it.valorUnitarioEstimado, "0.0001"),
                "pt": None if sigiloso else _q(it.valorTotal, "0.01"),
                "sig": sigiloso,
                "cat": it.itemCategoriaNome,
                "ncm": it.ncmNbsCodigo,
                "sit": it.situacaoCompraItemNome,
                "rec": rec,
            },
        )


def _contratacoes(client: SourceClient, params: dict[str, Any]) -> list[Contratacao]:
    resultado: list[Contratacao] = []
    for pagina in range(1, MAX_PAGINAS + 1):
        bruto = client.get_json(
            "/consulta/v1/contratacoes/publicacao",
            params={**params, "pagina": pagina, "tamanhoPagina": TAMANHO_PAGINA},
        )
        if bruto is None:  # 204: nenhuma contratação no recorte
            return resultado
        if not isinstance(bruto, dict) or not isinstance(bruto.get("data"), list):
            raise RespostaInvalida("contratações: envelope fora do contrato")
        resultado += [Contratacao.model_validate(x) for x in bruto["data"]]
        if not bruto.get("paginasRestantes"):
            return resultado
    raise RespostaInvalida(f"contratações: limite de {MAX_PAGINAS} páginas atingido")


def _itens(client: SourceClient, c: Contratacao) -> list[Item]:
    cnpj = _cnpj_orgao(c)
    itens: list[Item] = []
    for pagina in range(1, MAX_PAGINAS + 1):
        bruto = client.get_json(
            f"/pncp/v1/orgaos/{cnpj}/compras/{c.anoCompra}/{c.sequencialCompra}/itens",
            params={"pagina": pagina, "tamanhoPagina": TAMANHO_PAGINA},
        )
        if not bruto:
            return itens
        if not isinstance(bruto, list):
            raise RespostaInvalida("itens: esperado um array")
        itens += [Item.model_validate(x) for x in bruto]
        if len(bruto) < TAMANHO_PAGINA:
            return itens
    raise RespostaInvalida("itens: limite de páginas atingido")


def sincronizar(
    engine: Engine,
    client: SourceClient,
    *,
    municipio_ibge: str,
    data_inicial: date,
    data_final: date,
    modalidades: list[int] | None = None,
    com_itens: bool = True,
    job_id: uuid.UUID | None = None,
    triggered_by: uuid.UUID | None = None,
    heartbeat: Callable[[], None] = lambda: None,
) -> core.Contagem:
    if not re.fullmatch(r"[0-9]{7}", municipio_ibge) or data_final < data_inicial:
        raise RespostaInvalida("recorte inválido (município IBGE ou período)")
    with engine.connect() as conn:
        fonte = core.get_fonte(conn, SOURCE_CODE)
    contagem = core.Contagem()
    run_id = core.start_run(engine, fonte, "contratacoes", job_id=job_id, triggered_by=triggered_by)
    try:
        dominio = sincronizar_modalidades(engine, client, fonte, run_id, contagem)
        alvo = modalidades or [m.id for m in dominio if m.statusAtivo]
        for mod in alvo:
            achadas = _contratacoes(
                client,
                {
                    "dataInicial": data_inicial.strftime("%Y%m%d"),
                    "dataFinal": data_final.strftime("%Y%m%d"),
                    "codigoModalidadeContratacao": mod,
                    "codigoMunicipioIbge": municipio_ibge,
                },
            )
            for c in achadas:
                itens = _itens(client, c) if com_itens else []
                with engine.begin() as conn:
                    _gravar_contratacao(conn, fonte, c, run_id, contagem)
                    _gravar_itens(conn, fonte, c, itens, run_id, contagem)
                heartbeat()
    except Exception as exc:
        core.finish_run(engine, run_id, "falha", contagem, f"{type(exc).__name__}: {exc}")
        raise
    core.finish_run(engine, run_id, "sucesso", contagem)
    return contagem
