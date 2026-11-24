/**
 * Formatação para exibição (pt-BR, fuso America/Sao_Paulo).
 *
 * Dinheiro chega da API como string decimal ("227282.00") ou null. A string é entregue
 * diretamente ao Intl.NumberFormat (que formata decimais exatos, sem conversão para float);
 * null significa ausência do dado e é exibido como "Não informado" — nunca como R$ 0,00.
 */
export const NAO_INFORMADO = "Não informado";
export const FUSO = "America/Sao_Paulo";

const DECIMAL = /^-?\d+(\.\d+)?$/;

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const inteiro = new Intl.NumberFormat("pt-BR");
const instante = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "227282.00" → "R$ 227.282,00"; null/ausente → "Não informado". */
export function formatarMoeda(valor: string | null | undefined): string {
  if (valor == null) return NAO_INFORMADO;
  const texto = valor.trim();
  if (!DECIMAL.test(texto)) return NAO_INFORMADO;
  return moeda.format(texto as Intl.StringNumericLiteral);
}

export function temValor(valor: string | null | undefined): valor is string {
  return valor != null && DECIMAL.test(valor.trim());
}

export function formatarInteiro(valor: number | null | undefined): string {
  return valor == null ? NAO_INFORMADO : inteiro.format(valor);
}

/** Data de negócio ISO ("2025-12-04") → "04/12/2025", sem conversão de fuso. */
export function formatarData(valor: string | null | undefined): string {
  if (!valor) return NAO_INFORMADO;
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : valor;
}

/** Instante UTC ISO → "24/11/2026, 10:00" no horário de Brasília. */
export function formatarInstante(valor: string | null | undefined): string {
  if (!valor) return NAO_INFORMADO;
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? valor : instante.format(data);
}

/** 14 dígitos → "11.804.208/0001-80"; outros formatos são exibidos como recebidos. */
export function formatarCnpj(valor: string | null | undefined): string {
  if (!valor) return NAO_INFORMADO;
  const m = /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/.exec(valor);
  return m ? `${m[1]}.${m[2]}.${m[3]}/${m[4]}-${m[5]}` : valor;
}

/** Remove acentos e caixa para comparações de texto no cliente. */
export function normalizarTexto(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

const FASES: Record<string, string> = {
  empenho: "Empenho",
  liquidacao: "Liquidação",
  pagamento: "Pagamento",
};

export function rotuloFase(fase: string): string {
  return FASES[fase] ?? fase;
}
