"""Documentos de identificação de pessoa jurídica.

CNPJ numérico com dígitos verificadores (módulo 11). PENDÊNCIA P18: verificar em fonte oficial a
adoção do CNPJ alfanumérico pela Receita Federal antes de ampliar esta validação.
"""

import re

_PESOS_1 = (5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2)
_PESOS_2 = (6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2)


def _dv(digitos: str, pesos: tuple[int, ...]) -> int:
    resto = sum(int(d) * p for d, p in zip(digitos, pesos, strict=True)) % 11
    return 0 if resto < 2 else 11 - resto


def normalizar_cnpj(valor: str) -> str:
    """Retorna o CNPJ só com dígitos ou levanta ValueError (formato ou dígito verificador)."""
    digitos = re.sub(r"[.\-/\s]", "", valor or "")
    if not re.fullmatch(r"[0-9]{14}", digitos) or len(set(digitos)) == 1:
        raise ValueError("CNPJ inválido")
    if _dv(digitos[:12], _PESOS_1) != int(digitos[12]) or _dv(digitos[:13], _PESOS_2) != int(
        digitos[13]
    ):
        raise ValueError("CNPJ inválido (dígito verificador)")
    return digitos
