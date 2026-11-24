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

// ------------------------------------------------------------------ comparação exata

const DECIMAL_NAO_NEGATIVO = /^(\d+)(?:\.(\d+))?$/;

/** Dois decimais não negativos ("12.5", "100", 7) na mesma escala, como BigInt (sem float). */
function emEscala(a: string | number, b: string | number): [bigint, bigint] | null {
  const pa = DECIMAL_NAO_NEGATIVO.exec(String(a).trim());
  const pb = DECIMAL_NAO_NEGATIVO.exec(String(b).trim());
  if (!pa || !pb) return null;
  const casas = Math.max(pa[2]?.length ?? 0, pb[2]?.length ?? 0);
  const escalar = (inteiro: string, fracao = "") => BigInt(`${inteiro}${fracao.padEnd(casas, "0")}`);
  return [escalar(pa[1] ?? "0", pa[2]), escalar(pb[1] ?? "0", pb[2])];
}

/**
 * Compara decimais não negativos recebidos da API como texto (ex.: gasto e orçamento em USD):
 * -1, 0 ou 1; null se algum não for decimal. Exato (BigInt), nunca por Number/parseFloat.
 */
export function compararDecimais(a: string | number, b: string | number): -1 | 0 | 1 | null {
  const par = emEscala(a, b);
  if (!par) return null;
  const [x, y] = par;
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * Percentual inteiro (arredondado para baixo) de `uso` sobre `limite`, para barras de uso.
 * Calculado em BigInt; null quando o limite é zero ou algum valor não é decimal.
 */
export function percentualDecimal(uso: string | number, limite: string | number): number | null {
  const par = emEscala(uso, limite);
  if (!par) return null;
  const [x, y] = par;
  if (y === BigInt(0)) return null;
  return Number((x * BigInt(100)) / y);
}
