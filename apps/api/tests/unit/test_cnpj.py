import pytest

from virtusgov.documentos import extrair_cnpj, formatar_cnpj, normalizar_cnpj


@pytest.mark.parametrize("valido", ["11804208000180", "11.804.208/0001-80", " 11804208000180 "])
def test_cnpj_valido_normalizado(valido: str) -> None:
    assert normalizar_cnpj(valido) == "11804208000180"


@pytest.mark.parametrize("invalido", ["11804208000181", "00000000000000", "123", "abc", ""])
def test_cnpj_invalido(invalido: str) -> None:
    with pytest.raises(ValueError):
        normalizar_cnpj(invalido)


@pytest.mark.parametrize("entrada", ["12ABC34501DE35", "12.ABC.345/01DE-35", "12.abc.345/01de-35"])
def test_cnpj_alfanumerico_exemplo_oficial(entrada: str) -> None:
    """Exemplo do manual oficial (Serpro/Receita): 12.ABC.345/01DE-35 (1º DV 3, 2º DV 5)."""
    assert normalizar_cnpj(entrada) == "12ABC34501DE35"


@pytest.mark.parametrize(
    "invalido",
    [
        "12ABC34501DE36",  # 2º DV errado
        "12ABC34501DE45",  # 1º DV errado
        "12ABC34501DEA5",  # DV não numérico
        "12ABC-34501DE3",  # 13 caracteres úteis
        "12ÁBC34501DE35",  # fora de [0-9A-Z]
        "AAAAAAAAAAAAAA",
    ],
)
def test_cnpj_alfanumerico_invalido(invalido: str) -> None:
    with pytest.raises(ValueError):
        normalizar_cnpj(invalido)


@pytest.mark.parametrize(
    ("bruto", "esperado"),
    [
        ("11.804.208/0001-80", "11804208000180"),
        ("12.ABC.345/01DE-35", "12ABC34501DE35"),
        ("***.123.456-**", None),  # CPF mascarado pela fonte: nunca guardar
        ("123.456.789-01", None),  # CPF completo
        ("", None),
        (None, None),
    ],
)
def test_extrair_cnpj_de_fonte(bruto: str | None, esperado: str | None) -> None:
    assert extrair_cnpj(bruto) == esperado


def test_formatar_cnpj() -> None:
    assert formatar_cnpj("12ABC34501DE35") == "12.ABC.345/01DE-35"
    assert formatar_cnpj("11804208000180") == "11.804.208/0001-80"
