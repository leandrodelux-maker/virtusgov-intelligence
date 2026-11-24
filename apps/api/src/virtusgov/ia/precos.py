"""Tabela de preços (USD por milhão de tokens) para estimar e registrar custo.

Fontes consultadas em 24/11/2026 (evidências em docs/evidencias):
- Anthropic: tabela de preços de primeira parte (etapa 12);
- OpenAI: https://developers.openai.com/api/docs/pricing ("Short context" = até 272 mil tokens
  de entrada; o contexto enviado pelo assistente é muito menor);
- Gemini: https://ai.google.dev/gemini-api/docs/pricing — gemini-3.8-flash custa US$ 0,75 /
  US$ 3,75 até 31/12/2026 e US$ 1,50 / US$ 7,50 a partir de 01/01/2027; usamos o valor MAIOR
  (conservador para o limite de gasto). Saída inclui tokens de raciocínio ("thinking").
Confirmar na página oficial antes de produção. Modelo fora da tabela não é chamado (custo
desconhecido = sem limite verificável).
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
    "gpt-6.2-astra": (Decimal("8.00"), Decimal("40.00")),
    "gpt-6.2-sol": (Decimal("2.00"), Decimal("10.00")),
    "gemini-3.8-flash": (Decimal("1.50"), Decimal("7.50")),
}
# Reserva para modelo servido fora da tabela: só acontece no fallback de recusa do servidor da
# Anthropic (OpenAI e Gemini são chamados apenas com modelo da tabela).
_MAIS_CARO = max(
    (v for k, v in PRECOS_USD_POR_MTOK.items() if k.startswith("claude-")), key=lambda p: p[1]
)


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
