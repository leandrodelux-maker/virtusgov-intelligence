import pytest

from virtusgov.documentos import normalizar_cnpj


@pytest.mark.parametrize("valido", ["11804208000180", "11.804.208/0001-80", " 11804208000180 "])
def test_cnpj_valido_normalizado(valido: str) -> None:
    assert normalizar_cnpj(valido) == "11804208000180"


@pytest.mark.parametrize("invalido", ["11804208000181", "00000000000000", "123", "abc", ""])
def test_cnpj_invalido(invalido: str) -> None:
    with pytest.raises(ValueError):
        normalizar_cnpj(invalido)
