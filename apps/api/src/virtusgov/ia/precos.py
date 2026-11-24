"""Tabela de preços (USD por milhão de tokens) para estimar e registrar custo.

Fonte: tabela de preços de primeira parte da Anthropic conforme referência consultada em
24/11/2026 (registrada em docs/evidencias/2026-11-24-etapa-12-ia.md). Confirmar na página
oficial de preços antes de produção. Modelo fora da tabela não é chamado (custo desconhecido
= sem limite verificável).
"""

from decimal import Decimal

MILHAO = Decimal(1_000_000)
PRECOS_USD_POR_MTOK: dict[str, tuple[Decimal, Decimal]] = {
    "claude-opus-5-5": (Decimal("4.00"), Decimal("20.00")),
    "claude-opus-5": (Decimal("5.00"), Decimal("25.00")),
    "claude-opus-4-8": (Decimal("5.00"), Decimal("25.00")),
    "claude-sonnet-5-5": (Decimal("2.00"), Decimal("10.00")),
    "claude-sonnet-5": (Decimal("2.00"), Decimal("10.00")),
    # Haiku 5.5: preço para prompts de até 100 mil tokens (o contexto enviado é bem menor).
    "claude-haiku-5-5": (Decimal("0.10"), Decimal("0.50")),
}
_MAIS_CARO = max(PRECOS_USD_POR_MTOK.values(), key=lambda p: p[1])


def conhecido(modelo: str) -> bool:
    return modelo in PRECOS_USD_POR_MTOK


def custo(modelo: str, tokens_entrada: int, tokens_saida: int) -> Decimal:
    """Custo em USD (6 casas). Modelo servido fora da tabela (ex.: fallback) usa o mais caro."""
    entrada, saida = PRECOS_USD_POR_MTOK.get(modelo, _MAIS_CARO)
    total = (entrada * tokens_entrada + saida * tokens_saida) / MILHAO
    return total.quantize(Decimal("0.000001"))


def custo_maximo(modelo: str, caracteres_entrada: int, max_tokens: int) -> Decimal:
    """Teto conservador antes da chamada: ~1 token a cada 3 caracteres + saída máxima."""
    return custo(modelo, caracteres_entrada // 3 + 2000, max_tokens)
