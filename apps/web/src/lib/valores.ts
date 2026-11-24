/**
 * Entrada de valores monetários digitados no formato brasileiro ("1.500,00") convertida para a
 * string decimal da API ("1500.00") exclusivamente por manipulação de texto — nunca por
 * Number/parseFloat, que perderia precisão (ex.: 0,1 + 0,2). Limites espelham a API
 * (NUMERIC com até 18 dígitos e 2 casas decimais → até 16 dígitos inteiros).
 *
 * Sem importações: o módulo é testado diretamente pelo Playwright (e2e/valores.spec.ts).
 */
export const DIGITOS_INTEIROS_MAX = 16;

export type ResultadoValor = { ok: true; valor: string } | { ok: false; erro: string };

/** Inteiro com milhar por ponto ("1.500.000") ou sem separador ("1500"); centavos com vírgula. */
const FORMATO_BRASILEIRO = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/;

export function converterValorBrasileiro(
  texto: string,
  { permitirZero = false }: { permitirZero?: boolean } = {},
): ResultadoValor {
  // aceita "R$ 1.500,00" (inclusive o espaço não separável do Intl) e espaços nas pontas
  const limpo = texto.replace(/^\s*R\$/i, "").replace(/\s+/g, "");
  if (!limpo) return { ok: false, erro: "Informe o valor." };
  if (limpo.startsWith("-")) return { ok: false, erro: "Informe um valor positivo." };

  const partes = FORMATO_BRASILEIRO.exec(limpo);
  if (!partes) {
    if (/^\d+\.\d{1,2}$/.test(limpo)) {
      return { ok: false, erro: "Use vírgula para separar os centavos (ex.: 1.500,50)." };
    }
    return { ok: false, erro: "Valor inválido. Use o formato 1.500,00." };
  }

  const centavosDigitados = partes[2] ?? "";
  if (centavosDigitados.length > 2) return { ok: false, erro: "Use no máximo 2 casas decimais." };

  const inteiros = (partes[1] ?? "").replaceAll(".", "").replace(/^0+(?=\d)/, "");
  if (inteiros.length > DIGITOS_INTEIROS_MAX) {
    return { ok: false, erro: "Valor acima do limite aceito." };
  }
  const centavos = centavosDigitados.padEnd(2, "0");
  if (!permitirZero && inteiros === "0" && centavos === "00") {
    return { ok: false, erro: "O valor deve ser maior que zero." };
  }
  return { ok: true, valor: `${inteiros}.${centavos}` };
}
