from decimal import Decimal

from virtusgov import precos
from virtusgov.ingestion.pncp import normalizar_texto, normalizar_unidade


def D(*valores: str) -> list[Decimal]:  # noqa: N802
    return [Decimal(v) for v in valores]


def test_quartis_e_mediana_em_decimal() -> None:
    e = precos.estatisticas(D("10", "12", "11", "13", "12"))
    assert e.mediana == Decimal("12") and e.minimo == Decimal("10") and e.maximo == Decimal("13")
    assert e.media == Decimal("11.6000")
    assert e.q1 == Decimal("11") and e.q3 == Decimal("12")


def test_outlier_excluido_com_justificativa() -> None:
    r = precos.analisar(D("10.00", "11.00", "12.00", "11.50", "10.50", "95.00"))
    assert [o.valor for o in r.outliers] == [Decimal("95.00")]
    assert "acima" in r.outliers[0].motivo
    assert r.mantidos == 5 and r.estatisticas is not None
    assert r.estatisticas.maximo == Decimal("12.00")


def test_amostra_pequena_nao_exclui_e_alerta() -> None:
    r = precos.analisar(D("10.00", "95.00"))
    assert r.outliers == [] and r.suficiente is False
    assert any("insuficiente" in a for a in r.alertas)


def test_amostra_vazia() -> None:
    r = precos.analisar([])
    assert r.estatisticas is None and r.suficiente is False


def test_normalizacao_de_unidades_e_texto() -> None:
    assert normalizar_unidade("UN") == normalizar_unidade("Unidade") == "unidade"
    assert normalizar_unidade("CX.") == "caixa"
    assert normalizar_unidade("Kg") == "kg"
    assert normalizar_unidade("  ") is None
    assert normalizar_texto("Álcool  em GEL 70%") == "alcool em gel 70"
