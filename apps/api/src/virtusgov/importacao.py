"""Staging de importação de arquivos oficiais (CSV) sem API verificada.

O layout do arquivo NÃO é presumido: o usuário informa o mapeamento campo-destino → coluna.
Validação por tipo (CNPJ com DV, código IBGE, valor em formato brasileiro, data), chave natural
por modelo e detecção de duplicidade. Nada é aprovado sem revisão humana.
"""

import csv
import io
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from virtusgov.documentos import normalizar_cnpj
from virtusgov.ingestion.cgu import parse_data, parse_valor
from virtusgov.ingestion.http import RespostaInvalida

MAX_COLUNAS = 200
MAX_LINHAS = 100_000

# Modelos: campo → (tipo, obrigatório). A chave natural define a duplicidade.
MODELOS: dict[str, dict[str, Any]] = {
    "emendas_estaduais": {
        "fontes": {"goias.sislog", "goias.dados_abertos"},
        "campos": {
            "numero_emenda": ("texto", True),
            "ano": ("ano", True),
            "autor": ("texto", True),
            "cnpj_beneficiario": ("cnpj", True),
            "municipio_ibge": ("ibge", False),
            "valor": ("valor", True),
            "situacao": ("texto", False),
            "data": ("data", False),
        },
        "chave": ("numero_emenda", "ano", "cnpj_beneficiario"),
    },
    "repasses_fns": {
        "fontes": {"fns"},
        "campos": {
            "cnpj_beneficiario": ("cnpj", True),
            "competencia": ("texto", True),
            "bloco": ("texto", False),
            "acao": ("texto", False),
            "valor": ("valor", True),
            "data_pagamento": ("data", False),
            "documento": ("texto", False),
        },
        "chave": ("cnpj_beneficiario", "competencia", "acao", "documento"),
    },
    "planos_investsus": {
        "fontes": {"investsus"},
        "campos": {
            "numero_proposta": ("texto", True),
            "cnpj_beneficiario": ("cnpj", True),
            "objeto": ("texto", True),
            "valor_proposto": ("valor", False),
            "situacao": ("texto", False),
            "data": ("data", False),
        },
        "chave": ("numero_proposta",),
    },
}


class ArquivoInvalido(ValueError):
    pass


class MapeamentoInvalido(ValueError):
    pass


@dataclass
class Arquivo:
    codificacao: str
    delimitador: str
    colunas: list[str]
    linhas: list[dict[str, str]]


@dataclass
class Linha:
    numero: int
    bruto: dict[str, str]
    normalizado: dict[str, str | None]
    erros: list[dict[str, str]] = field(default_factory=list)
    chave: str | None = None
    duplicada: bool = False


def ler_csv(data: bytes) -> Arquivo:
    if not data.strip():
        raise ArquivoInvalido("Arquivo vazio.")
    if b"\x00" in data:
        raise ArquivoInvalido("Arquivo binário: envie um CSV de texto.")
    for codificacao in ("utf-8-sig", "cp1252"):
        try:
            texto = data.decode(codificacao)
            break
        except UnicodeDecodeError:
            continue
    else:  # pragma: no cover — cp1252 decodifica quase tudo
        raise ArquivoInvalido("Codificação não reconhecida (use UTF-8).")
    primeira = texto.splitlines()[0]
    delimitador = max((";", ",", "\t", "|"), key=primeira.count)
    try:
        leitor = csv.reader(io.StringIO(texto, newline=""), delimiter=delimitador, strict=True)
        linhas = list(leitor)
    except csv.Error as exc:
        raise ArquivoInvalido(f"CSV malformado: {exc}") from exc
    if not linhas or len(linhas) < 2:
        raise ArquivoInvalido("O arquivo precisa de cabeçalho e ao menos uma linha de dados.")
    colunas = [c.strip() for c in linhas[0]]
    if len(colunas) > MAX_COLUNAS or len(set(colunas)) != len(colunas) or "" in colunas:
        raise ArquivoInvalido("Cabeçalho inválido (colunas vazias, repetidas ou em excesso).")
    if len(linhas) - 1 > MAX_LINHAS:
        raise ArquivoInvalido(f"Limite de {MAX_LINHAS} linhas por lote.")
    registros = []
    for n, valores in enumerate(linhas[1:], start=2):
        if not any(v.strip() for v in valores):
            continue
        if len(valores) != len(colunas):
            raise ArquivoInvalido(f"Linha {n}: {len(valores)} colunas, esperado {len(colunas)}.")
        registros.append(dict(zip(colunas, (v.strip() for v in valores), strict=True)))
    return Arquivo(
        "utf-8" if codificacao == "utf-8-sig" else codificacao, delimitador, colunas, registros
    )


def _converter(tipo: str, valor: str) -> str:
    if tipo == "texto":
        return valor
    if tipo == "cnpj":
        return normalizar_cnpj(valor)
    if tipo == "ibge":
        if not (valor.isdigit() and len(valor) == 7):
            raise ValueError("código IBGE deve ter 7 dígitos")
        return valor
    if tipo == "ano":
        if not (valor.isdigit() and 1990 <= int(valor) <= 2100):
            raise ValueError("ano inválido")
        return valor
    try:
        if tipo == "valor":
            convertido = parse_valor(valor)
            if convertido is None:
                raise ValueError("valor ausente")
            return format(convertido, "f")
        if tipo == "data":
            d = parse_data(valor)
            return d.isoformat() if isinstance(d, date) else ""
    except (RespostaInvalida, InvalidOperation) as exc:
        raise ValueError(str(exc)) from exc
    raise ValueError(f"tipo desconhecido: {tipo}")


def validar(arquivo: Arquivo, modelo: str, mapeamento: dict[str, str]) -> list[Linha]:
    spec = MODELOS.get(modelo)
    if spec is None:
        raise MapeamentoInvalido("Modelo de importação desconhecido.")
    campos: dict[str, tuple[str, bool]] = spec["campos"]
    for campo, (_, obrigatorio) in campos.items():
        if obrigatorio and campo not in mapeamento:
            raise MapeamentoInvalido(f"Campo obrigatório sem coluna mapeada: {campo}.")
    for campo, coluna in mapeamento.items():
        if campo not in campos:
            raise MapeamentoInvalido(f"Campo de destino inexistente: {campo}.")
        if coluna not in arquivo.colunas:
            raise MapeamentoInvalido(f"A coluna '{coluna}' não existe no arquivo.")
    vistos: set[str] = set()
    resultado: list[Linha] = []
    for n, bruto in enumerate(arquivo.linhas, start=2):
        linha = Linha(numero=n, bruto=bruto, normalizado={})
        for campo, (tipo, obrigatorio) in campos.items():
            origem = mapeamento.get(campo)
            valor = bruto.get(origem, "") if origem else ""
            if not valor:
                linha.normalizado[campo] = None
                if obrigatorio:
                    linha.erros.append({"campo": campo, "mensagem": "valor obrigatório ausente"})
                continue
            try:
                linha.normalizado[campo] = _converter(tipo, valor)
            except ValueError as exc:
                linha.normalizado[campo] = None
                linha.erros.append({"campo": campo, "mensagem": str(exc)})
        if not linha.erros:
            linha.chave = "|".join(str(linha.normalizado.get(c) or "") for c in spec["chave"])
            linha.duplicada = linha.chave in vistos
            vistos.add(linha.chave)
        resultado.append(linha)
    return resultado


def valor_decimal(texto: str | None) -> Decimal | None:
    return Decimal(texto) if texto else None
