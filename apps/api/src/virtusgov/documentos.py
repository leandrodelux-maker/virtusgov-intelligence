"""Documentos de identificação de pessoa jurídica.

CNPJ alfanumérico (IN RFB 2.229/2024, em vigor desde 27/07/2026): 12 caracteres em [0-9A-Z]
seguidos de 2 dígitos verificadores numéricos. O DV usa módulo 11 com pesos de 2 a 9 da direita
para a esquerda; cada caractere vale "código ASCII menos 48" (0 a 9 valem 0 a 9, A vale 17,
Z vale 42). Para
CNPJs só com algarismos o resultado é idêntico ao cálculo tradicional. Fonte: manual oficial
"Cálculo dos dígitos verificadores de CNPJ alfanumérico" (Serpro/Receita Federal), evidência em
docs/evidencias/2026-11-24-etapa-16-cnpj-alfanumerico.md.
"""

import re

# Usado também nos padrões das rotas e nas restrições do banco (migração 0016).
PADRAO_CNPJ = r"^[0-9A-Z]{12}[0-9]{2}$"
_FORMATO = re.compile(r"[0-9A-Z]{12}[0-9]{2}")
_SEPARADORES = re.compile(r"[.\-/\s]")
_PESOS_1 = (5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2)
_PESOS_2 = (6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2)


def _dv(base: str, pesos: tuple[int, ...]) -> int:
    resto = sum((ord(c) - 48) * p for c, p in zip(base, pesos, strict=True)) % 11
    return 0 if resto < 2 else 11 - resto


def _limpar(valor: str | None) -> str:
    return _SEPARADORES.sub("", valor or "").upper()


def normalizar_cnpj(valor: str) -> str:
    """Retorna o CNPJ sem pontuação e em maiúsculas, ou levanta ValueError (formato ou DV)."""
    cnpj = _limpar(valor)
    if not _FORMATO.fullmatch(cnpj) or len(set(cnpj)) == 1:
        raise ValueError("CNPJ inválido")
    if _dv(cnpj[:12], _PESOS_1) != int(cnpj[12]) or _dv(cnpj[:13], _PESOS_2) != int(cnpj[13]):
        raise ValueError("CNPJ inválido (dígito verificador)")
    return cnpj


def extrair_cnpj(bruto: str | None) -> str | None:
    """CNPJ de um campo de fonte externa, ou None se não for CNPJ.

    Remove só pontuação (nunca letras): CPF mascarado pela fonte ("***.123.456-**") ou CPF
    completo (11 dígitos) devolvem None — CPF nunca é guardado (minimização, LGPD). O DV não é
    exigido aqui para não descartar silenciosamente o registro da fonte; quem consulta por CNPJ
    valida a entrada com `normalizar_cnpj`.
    """
    cnpj = _limpar(bruto)
    return cnpj if _FORMATO.fullmatch(cnpj) else None


def formatar_cnpj(cnpj: str) -> str:
    """12.ABC.345/01DE-35 — mesma máscara para numérico e alfanumérico."""
    return f"{cnpj[:2]}.{cnpj[2:5]}.{cnpj[5:8]}/{cnpj[8:12]}-{cnpj[12:]}"
