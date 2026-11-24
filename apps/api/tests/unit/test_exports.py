from datetime import date
from decimal import Decimal

from virtusgov.exports import csv_bytes, safe_cell


def test_celulas_perigosas_sao_neutralizadas() -> None:
    for perigoso in ['=HYPERLINK("http://x")', "+1+1", "-2+3", "@SUM(A1)", "\tcmd", "\rcmd"]:
        assert safe_cell(perigoso).startswith("'"), perigoso


def test_valores_normais_preservados_e_formatados_em_pt_br() -> None:
    assert safe_cell("Bancada de Goiás") == "Bancada de Goiás"
    assert safe_cell(Decimal("227282.00")) == "227282,00"
    assert safe_cell(Decimal("-1500.10")) == "-1500,10", "número negativo não é fórmula"
    assert safe_cell(None) == ""
    assert safe_cell(date(2025, 12, 4)) == "04/12/2025"
    assert safe_cell(2025) == "2025"


def test_csv_com_bom_ponto_e_virgula_e_aspas() -> None:
    data = csv_bytes(["Código", "Autor"], [["71100002", 'Nome "com" aspas; e ponto-e-vírgula']])
    assert data.startswith(b"\xef\xbb\xbf")
    texto = data.decode("utf-8-sig")
    assert texto.splitlines()[0] == "Código;Autor"
    assert texto.splitlines()[1] == '71100002;"Nome ""com"" aspas; e ponto-e-vírgula"'
