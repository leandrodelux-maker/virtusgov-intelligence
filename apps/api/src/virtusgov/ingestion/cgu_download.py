"""CGU — download oficial de emendas parlamentares (dados abertos; não usa a chave da API).

Contrato verificado em 24/11/2026 com o arquivo real (docs/integrations/cgu-download.md):
GET https://portaldatransparencia.gov.br/download-de-dados/emendas-parlamentares/UNICO → 302 para
dadosabertos-download.cgu.gov.br → ZIP com CSVs separados por `;`, codificação cp1252, valores
no formato brasileiro (`112454355,00`). Usamos:
- `EmendasParlamentares.csv`: uma linha por emenda (totais empenhado/liquidado/pago/restos);
- `EmendasParlamentares_PorFavorecido.csv`: valor recebido por favorecido e mês.

Recorte por UF (siglas): emendas com a UF de aplicação no recorte OU com favorecido no recorte.
Só favorecido PESSOA JURÍDICA é guardado (CPF nunca). Cabeçalho diferente do contrato = falha
explícita (a fonte mudou; nada é gravado por suposição). Ausência de valor = NULL, nunca zero.
"""

import csv
import io
import re
import tempfile
import uuid
import zipfile
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

from sqlalchemy import Connection, Engine, text

from virtusgov.documentos import extrair_cnpj
from virtusgov.ids import new_id
from virtusgov.ingestion import core
from virtusgov.ingestion.http import RespostaInvalida, SourceClient

SOURCE_CODE = "cgu.download"
JOB_TYPE = "cgu.download.emendas"
CAMINHO = "/download-de-dados/emendas-parlamentares/UNICO"
HOSTS = frozenset({"portaldatransparencia.gov.br", "dadosabertos-download.cgu.gov.br"})
MAX_ZIP = 400 * 1024 * 1024
LOTE = 500
ARQ_EMENDAS = "EmendasParlamentares.csv"
ARQ_FAVORECIDOS = "EmendasParlamentares_PorFavorecido.csv"
SEM_INFORMACAO = {"", "Sem informação", "sem informação", "Não se aplica", "S/I"}
CODIGO_EMENDA = re.compile(r"[0-9]{8,20}")

COLUNAS_EMENDAS = (
    "Código da Emenda",
    "Ano da Emenda",
    "Tipo de Emenda",
    "Código do Autor da Emenda",
    "Nome do Autor da Emenda",
    "Número da emenda",
    "Localidade de aplicação do recurso",
    "Código UF IBGE",
    "Nome Função",
    "Nome Subfunção",
    "Valor Empenhado",
    "Valor Liquidado",
    "Valor Pago",
    "Valor Restos A Pagar Inscritos",
    "Valor Restos A Pagar Cancelados",
    "Valor Restos A Pagar Pagos",
)
COLUNAS_FAVORECIDOS = (
    "Código da Emenda",
    "Ano/Mês",
    "Código do Favorecido",
    "Favorecido",
    "Natureza Jurídica",
    "Tipo Favorecido",
    "UF Favorecido",
    "Município Favorecido",
    "Valor Recebido",
)


def build_client(fonte: core.Fonte, **kwargs: Any) -> SourceClient:
    return SourceClient(
        base_url=fonte.base_url or "https://portaldatransparencia.gov.br",
        allowed_hosts=HOSTS,
        min_interval_seconds=fonte.min_interval_ms / 1000,
        timeout_seconds=300.0,
        max_bytes=MAX_ZIP,
        **kwargs,
    )


def valor(texto: str) -> Decimal | None:
    t = (texto or "").strip()
    if t in SEM_INFORMACAO:
        return None
    if "," in t:
        t = t.replace(".", "").replace(",", ".")
    try:
        return Decimal(t).quantize(Decimal("0.01"))
    except InvalidOperation as exc:
        raise RespostaInvalida(f"valor fora do formato esperado: {texto[:30]!r}") from exc


def _texto(v: str | None) -> str | None:
    v = (v or "").strip()
    return None if v in SEM_INFORMACAO else v


def _linhas(z: zipfile.ZipFile, nome: str, exigidas: tuple[str, ...]) -> Iterator[dict[str, str]]:
    try:
        bruto = z.open(nome)
    except KeyError as exc:
        raise RespostaInvalida(f"arquivo {nome} ausente no pacote oficial") from exc
    with bruto, io.TextIOWrapper(bruto, encoding="cp1252", newline="") as texto:
        leitor = csv.reader(texto, delimiter=";")
        cabecalho = [c.strip() for c in next(leitor)]
        faltando = [c for c in exigidas if c not in cabecalho]
        if faltando:
            raise RespostaInvalida(f"{nome}: colunas ausentes (contrato mudou): {faltando}")
        for linha in leitor:
            if len(linha) != len(cabecalho):
                raise RespostaInvalida(f"{nome}: linha com {len(linha)} colunas")
            yield dict(zip(cabecalho, linha, strict=True))


@dataclass
class Recorte:
    siglas: frozenset[str]
    codigos_uf: frozenset[str]


def _recorte(conn: Connection, ufs: list[str]) -> Recorte:
    estados = conn.execute(text("SELECT code, acronym FROM public_data.states")).all()
    if not estados:
        raise ValueError("UFs ausentes: sincronize primeiro o IBGE (localidades)")
    por_codigo = {e.code: e.acronym for e in estados}
    siglas = {por_codigo.get(u, u).upper() for u in ufs}
    validas = {e.acronym for e in estados}
    if not siglas or not siglas <= validas:
        raise ValueError(f"UF inválida no recorte: {sorted(siglas - validas)}")
    return Recorte(frozenset(siglas), frozenset(e.code for e in estados if e.acronym in siglas))


def _somar(linhas: list[dict[str, str]], coluna: str) -> Decimal | None:
    valores = [v for v in (valor(linha[coluna]) for linha in linhas) if v is not None]
    return sum(valores, Decimal("0.00")) if valores else None


def _unico(linhas: list[dict[str, str]], coluna: str) -> str | None:
    """Valor da coluna; várias linhas com valores diferentes viram a lista distinta."""
    distintos = sorted({t for t in (_texto(linha[coluna]) for linha in linhas) if t})
    if not distintos:
        return None
    return distintos[0] if len(distintos) == 1 else " | ".join(distintos)[:500]


def _gravar_emenda(
    conn: Connection, fonte: core.Fonte, run_id: uuid.UUID, linhas: list[dict[str, str]]
) -> tuple[uuid.UUID | None, core.Outcome]:
    """Uma emenda pode ter várias linhas no arquivo oficial (ações, programas ou localidades
    diferentes): os valores são SOMADOS por emenda e o registro bruto guarda todas as linhas."""
    primeira = linhas[0]
    codigo = primeira["Código da Emenda"].strip()
    ano = int(primeira["Ano da Emenda"])
    rec, outcome = core.upsert_record(
        conn,
        source_id=fonte.id,
        dataset="emendas",
        external_key=codigo,
        payload={"linhas": linhas},
        fetched_at=datetime.now(UTC),
        run_id=run_id,
    )
    if outcome == "inalterado":
        existente = conn.execute(
            text("SELECT id FROM public_data.amendments WHERE year = :a AND code = :c"),
            {"a": ano, "c": codigo},
        ).scalar()
        if existente is not None:
            return existente, outcome
    amendment_id = conn.execute(
        text(
            """
            INSERT INTO public_data.amendments (id, year, code, number, type, author, author_name,
                spending_locality, function_name, subfunction_name, committed_amount,
                liquidated_amount, paid_amount, rp_registered_amount, rp_cancelled_amount,
                rp_paid_amount, source_record_id, updated_at)
            VALUES (:id, :ano, :cod, :num, :tipo, :autor, :nome, :loc, :fun, :sub, :emp, :liq,
                    :pag, :rpi, :rpc, :rpp, :src, now())
            ON CONFLICT (year, code) DO UPDATE SET number = EXCLUDED.number,
                type = EXCLUDED.type, author = EXCLUDED.author,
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
            "id": new_id(),
            "ano": ano,
            "cod": codigo,
            "num": _unico(linhas, "Número da emenda"),
            "tipo": _unico(linhas, "Tipo de Emenda"),
            "autor": _unico(linhas, "Código do Autor da Emenda"),
            "nome": _unico(linhas, "Nome do Autor da Emenda"),
            "loc": _unico(linhas, "Localidade de aplicação do recurso"),
            "fun": _unico(linhas, "Nome Função"),
            "sub": _unico(linhas, "Nome Subfunção"),
            "emp": _somar(linhas, "Valor Empenhado"),
            "liq": _somar(linhas, "Valor Liquidado"),
            "pag": _somar(linhas, "Valor Pago"),
            "rpi": _somar(linhas, "Valor Restos A Pagar Inscritos"),
            "rpc": _somar(linhas, "Valor Restos A Pagar Cancelados"),
            "rpp": _somar(linhas, "Valor Restos A Pagar Pagos"),
            "src": rec,
        },
    ).scalar_one()
    return amendment_id, outcome


def _gravar_repasse(
    conn: Connection,
    fonte: core.Fonte,
    run_id: uuid.UUID,
    amendment_id: uuid.UUID,
    cnpj: str,
    linha: dict[str, str],
) -> core.Outcome:
    ano_mes = int(linha["Ano/Mês"])
    rec, outcome = core.upsert_record(
        conn,
        source_id=fonte.id,
        dataset="emendas.favorecidos",
        external_key=f"{linha['Código da Emenda'].strip()}:{ano_mes}:{cnpj}",
        payload=linha,
        fetched_at=datetime.now(UTC),
        run_id=run_id,
        reference_date=date(ano_mes // 100, ano_mes % 100, 1),
    )
    if outcome == "inalterado":
        return outcome
    nome = _texto(linha["Favorecido"])
    conn.execute(
        text(
            """
            INSERT INTO public_data.amendment_recipients (id, amendment_id, year_month,
                favored_cnpj, favored_name, legal_nature, uf, municipality_name, amount,
                source_record_id)
            VALUES (:id, :a, :am, :c, :n, :nat, :uf, :mun, :v, :src)
            ON CONFLICT (amendment_id, year_month, favored_cnpj) DO UPDATE
               SET favored_name = EXCLUDED.favored_name, legal_nature = EXCLUDED.legal_nature,
                   uf = EXCLUDED.uf, municipality_name = EXCLUDED.municipality_name,
                   amount = EXCLUDED.amount, source_record_id = EXCLUDED.source_record_id,
                   updated_at = now()
            """
        ),
        {
            "id": new_id(),
            "a": amendment_id,
            "am": ano_mes,
            "c": cnpj,
            "n": nome,
            "nat": _texto(linha["Natureza Jurídica"]),
            "uf": (_texto(linha["UF Favorecido"]) or "").upper() or None,
            "mun": _texto(linha["Município Favorecido"]),
            "v": valor(linha["Valor Recebido"]),
            "src": rec,
        },
    )
    if nome:
        conn.execute(
            text(
                "INSERT INTO public_data.beneficiaries (cnpj, name, source_record_id) "
                "VALUES (:c, :n, :src) ON CONFLICT (cnpj) DO NOTHING"
            ),
            {"c": cnpj, "n": nome, "src": rec},
        )
    return outcome


def processar_pacote(
    engine: Engine,
    fonte: core.Fonte,
    run_id: uuid.UUID,
    pacote: zipfile.ZipFile,
    recorte: Recorte,
    contagem: core.Contagem,
    heartbeat: Callable[[], None] = lambda: None,
) -> None:
    repasses: list[tuple[str, dict[str, str]]] = []
    codigos_com_repasse: set[str] = set()
    for linha in _linhas(pacote, ARQ_FAVORECIDOS, COLUNAS_FAVORECIDOS):
        if (linha["UF Favorecido"] or "").strip().upper() not in recorte.siglas:
            continue
        cnpj = extrair_cnpj(linha["Código do Favorecido"])
        if linha["Tipo Favorecido"].strip() != "Pessoa Jurídica" or cnpj is None:
            continue  # pessoa física: nunca guardar (LGPD)
        repasses.append((cnpj, linha))
        codigos_com_repasse.add(linha["Código da Emenda"].strip())

    # Agrupa por código: a mesma emenda pode vir em várias linhas (somadas na gravação).
    # Linhas sem código no arquivo oficial ("Sem informação") não identificam uma emenda.
    grupos: dict[str, list[dict[str, str]]] = {}
    for linha in _linhas(pacote, ARQ_EMENDAS, COLUNAS_EMENDAS):
        codigo = linha["Código da Emenda"].strip()
        uf = (linha["Código UF IBGE"] or "").strip()[:2]
        if uf not in recorte.codigos_uf and codigo not in codigos_com_repasse:
            continue
        if not CODIGO_EMENDA.fullmatch(codigo):
            contagem.ignorados += 1
            continue
        grupos.setdefault(codigo, []).append(linha)

    ids: dict[str, uuid.UUID] = {}
    codigos = list(grupos)
    for inicio in range(0, len(codigos), LOTE):
        with engine.begin() as conn:
            for codigo in codigos[inicio : inicio + LOTE]:
                amendment_id, outcome = _gravar_emenda(conn, fonte, run_id, grupos[codigo])
                contagem.registrar(outcome)
                if amendment_id is not None:
                    ids[codigo] = amendment_id
        heartbeat()

    for inicio in range(0, len(repasses), LOTE):
        with engine.begin() as conn:
            for cnpj, linha in repasses[inicio : inicio + LOTE]:
                amendment_id = ids.get(linha["Código da Emenda"].strip())
                if amendment_id is None:
                    contagem.ignorados += 1  # favorecido de emenda ausente do arquivo de emendas
                    continue
                contagem.registrar(_gravar_repasse(conn, fonte, run_id, amendment_id, cnpj, linha))
        heartbeat()


def sincronizar(
    engine: Engine,
    client: SourceClient,
    *,
    ufs: list[str],
    job_id: uuid.UUID | None = None,
    triggered_by: uuid.UUID | None = None,
    heartbeat: Callable[[], None] = lambda: None,
    diretorio_temporario: Path | None = None,
) -> core.Contagem:
    with engine.connect() as conn:
        fonte = core.get_fonte(conn, SOURCE_CODE)
        recorte = _recorte(conn, ufs)
    contagem = core.Contagem()
    run_id = core.start_run(
        engine,
        fonte,
        "emendas",
        job_id=job_id,
        triggered_by=triggered_by,
        scope=",".join(sorted(recorte.siglas)),
    )
    try:
        if diretorio_temporario is not None:
            diretorio_temporario.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryFile(dir=diretorio_temporario) as arquivo:
            client.download(CAMINHO, arquivo)  # type: ignore[arg-type]  # arquivo binário temporário
            heartbeat()
            arquivo.seek(0)
            try:
                pacote = zipfile.ZipFile(arquivo)
            except zipfile.BadZipFile as exc:
                raise RespostaInvalida("o arquivo oficial não é um ZIP válido") from exc
            with pacote:
                processar_pacote(engine, fonte, run_id, pacote, recorte, contagem, heartbeat)
    except Exception as exc:
        core.finish_run(engine, run_id, "falha", contagem, f"{type(exc).__name__}: {exc}")
        raise
    core.finish_run(engine, run_id, "sucesso", contagem)
    return contagem
