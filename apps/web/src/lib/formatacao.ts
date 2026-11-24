/**
 * Formatação para exibição (pt-BR, fuso America/Sao_Paulo).
 *
 * Dinheiro chega da API como string decimal ("227282.00") ou null. A string é entregue
 * diretamente ao Intl.NumberFormat (que formata decimais exatos, sem conversão para float);
 * null significa ausência do dado e é exibido como "Não informado" — nunca como R$ 0,00.
 */
export const NAO_INFORMADO = "Não informado";
export const FUSO = "America/Sao_Paulo";

// Decimais em notação científica também chegam da API (Decimal("0E-8") é serializado assim):
// o Intl formata a string exata, com expoente, sem conversão para float.
const DECIMAL = /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/;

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

const precoUnitario = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
const decimalBr = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });

/**
 * Preço unitário (até 4 casas, como o PNCP informa): "0.0125" → "R$ 0,0125". Também usado nas
 * estatísticas da pesquisa de preços (média com 4 casas). A string decimal vai direto ao Intl.
 */
export function formatarPrecoUnitario(valor: string | null | undefined): string {
  if (!temValor(valor)) return NAO_INFORMADO;
  return precoUnitario.format(valor.trim() as Intl.StringNumericLiteral);
}

/** Número decimal sem unidade (ex.: quantidade "10.0000" → "10"); ausente → "Não informado". */
export function formatarDecimal(valor: string | null | undefined): string {
  if (!temValor(valor)) return NAO_INFORMADO;
  return decimalBr.format(valor.trim() as Intl.StringNumericLiteral);
}

/** Percentual já expresso em pontos percentuais ("20.68" → "20,68%"); nunca multiplica por 100. */
export function formatarPercentual(valor: string | null | undefined): string {
  if (!temValor(valor)) return NAO_INFORMADO;
  return `${decimalBr.format(valor.trim() as Intl.StringNumericLiteral)}%`;
}

const dolar = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});

/**
 * Valor em dólares americanos (orçamento e custo do assistente IA): "50.00" → "US$ 50,00";
 * custos por pergunta mantêm até 6 casas ("0.012345" → "US$ 0,012345"). A moeda fica explícita
 * no símbolo "US$"; a string decimal vai direto ao Intl (sem float).
 */
export function formatarUsd(valor: string | null | undefined): string {
  if (!temValor(valor)) return NAO_INFORMADO;
  return dolar.format(valor.trim() as Intl.StringNumericLiteral);
}

/** Mês de referência ISO ("2026-11-01") → "11/2026". */
export function formatarMesAno(valor: string | null | undefined): string {
  if (!valor) return NAO_INFORMADO;
  const partes = /^(\d{4})-(\d{2})/.exec(valor);
  return partes ? `${partes[2]}/${partes[1]}` : valor;
}

/** Competência AAAAMM (número ou texto, ex.: 202511) → "11/2025"; inválida → como recebida. */
export function formatarAnoMes(valor: number | string | null | undefined): string {
  if (valor == null || valor === "") return NAO_INFORMADO;
  const partes = /^(\d{4})(0[1-9]|1[0-2])$/.exec(String(valor));
  return partes ? `${partes[2]}/${partes[1]}` : String(valor);
}

/** Data de hoje no horário de Brasília, no formato ISO da API ("2026-11-24"). */
export function hojeEmBrasilia(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(agora);
}

/** Data ISO (aaaa-mm-dd) que existe no calendário (recusa 2026-02-30). */
export function dataIsoValida(valor: string): boolean {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!partes) return false;
  const [ano, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  return data.getUTCFullYear() === ano && data.getUTCMonth() === mes - 1 && data.getUTCDate() === dia;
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

/**
 * CNPJ normalizado (14 caracteres, numérico ou alfanumérico) → máscara única
 * ("11804208000180" → "11.804.208/0001-80"; "12ABC34501DE35" → "12.ABC.345/01DE-35").
 * Outros formatos (ex.: CPF mascarado pela fonte) são exibidos como recebidos.
 */
export function formatarCnpj(valor: string | null | undefined): string {
  if (!valor) return NAO_INFORMADO;
  const m = /^([0-9A-Z]{2})([0-9A-Z]{3})([0-9A-Z]{3})([0-9A-Z]{4})(\d{2})$/.exec(valor);
  return m ? `${m[1]}.${m[2]}.${m[3]}/${m[4]}-${m[5]}` : valor;
}

const tamanho = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** Tamanho de arquivo legível: "512 bytes", "12,4 KB", "3,1 MB" (base 1024). */
export function formatarBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return NAO_INFORMADO;
  if (bytes < 1024) return `${inteiro.format(bytes)} ${bytes === 1 ? "byte" : "bytes"}`;
  if (bytes < 1024 * 1024) return `${tamanho.format(bytes / 1024)} KB`;
  return `${tamanho.format(bytes / (1024 * 1024))} MB`;
}

/** Hash hexadecimal abreviado para exibição ("3f9a1c0b2e7d…"); o valor completo fica à parte. */
export function abreviarHash(hash: string, caracteres = 12): string {
  return hash.length > caracteres ? `${hash.slice(0, caracteres)}…` : hash;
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
