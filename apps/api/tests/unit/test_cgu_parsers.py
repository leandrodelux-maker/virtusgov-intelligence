"""Parsers estritos dos campos textuais da CGU (formato não especificado no OpenAPI — P15)."""

from datetime import date
from decimal import Decimal

import pytest

from virtusgov.ingestion import cgu
from virtusgov.ingestion.http import RespostaInvalida


@pytest.mark.parametrize(
    ("bruto", "esperado"),
    [
        ("227.282,00", Decimal("227282.00")),
        ("1.234.567,89", Decimal("1234567.89")),
        ("0,00", Decimal("0.00")),
        ("-1.500,10", Decimal("-1500.10")),
        ("999,5", Decimal("999.50")),
        ("227282.00", Decimal("227282.00")),
        ("R$ 227.282,00", Decimal("227282.00")),
    ],
)
def test_valor_em_formatos_inequivocos(bruto: str, esperado: Decimal) -> None:
    valor = cgu.parse_valor(bruto)
    assert valor == esperado
    assert valor is not None and valor.as_tuple().exponent == -2


@pytest.mark.parametrize("ausente", [None, "", "   ", "-"])
def test_valor_ausente_e_none_nao_zero(ausente: str | None) -> None:
    assert cgu.parse_valor(ausente) is None


@pytest.mark.parametrize("ambiguo", ["1.234", "1,234,567.00", "12.34.56", "abc", "1.234,5678"])
def test_valor_ambiguo_e_recusado(ambiguo: str) -> None:
    with pytest.raises(RespostaInvalida):
        cgu.parse_valor(ambiguo)


def test_float_nunca_e_usado() -> None:
    assert cgu.parse_valor("0,10") + cgu.parse_valor("0,20") == Decimal("0.30")  # type: ignore[operator]


@pytest.mark.parametrize(
    ("bruto", "esperado"),
    [
        ("04/12/2025", date(2025, 12, 4)),
        ("2025-12-04", date(2025, 12, 4)),
        (None, None),
        ("", None),
    ],
)
def test_datas(bruto: str | None, esperado: date | None) -> None:
    assert cgu.parse_data(bruto) == esperado


@pytest.mark.parametrize("ruim", ["12/04/25", "2025/12/04", "31/02/2025", "ontem"])
def test_data_invalida_e_recusada(ruim: str) -> None:
    with pytest.raises(RespostaInvalida):
        cgu.parse_data(ruim)


@pytest.mark.parametrize(
    ("bruto", "esperado"),
    [
        ("Pagamento", "pagamento"),
        ("EMPENHO", "empenho"),
        ("Liquidação", "liquidacao"),
        ("liquidacao", "liquidacao"),
        ("3", "pagamento"),
        ("1", "empenho"),
    ],
)
def test_fases(bruto: str, esperado: str) -> None:
    assert cgu.parse_fase(bruto) == esperado


def test_fase_desconhecida_e_recusada() -> None:
    with pytest.raises(RespostaInvalida):
        cgu.parse_fase("Saldo")


def test_codigo_de_documento_normalizado() -> None:
    assert cgu.parse_codigo_documento(" 257001000012025ob070620 ") == "257001000012025OB070620"
    with pytest.raises(RespostaInvalida):
        cgu.parse_codigo_documento("../../etc/passwd")


def test_link_oficial_somente_para_pagamento() -> None:
    assert cgu.link_oficial("pagamento", "257001000012025OB070620") == (
        "https://portaldatransparencia.gov.br/despesas/pagamento/257001000012025OB070620"
    )
    assert cgu.link_oficial("empenho", "257001000012025NE000001") is None
