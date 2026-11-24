import { formatarMoeda, formatarPercentual, NAO_INFORMADO, temValor } from "./formatacao";

/**
 * Inteligência fiscal (SICONFI › RREO). Filtros na URL espelham a validação da API
 * (GET /api/v1/fiscal/rreo): município com 7 dígitos e exercício 2000–2100 obrigatórios;
 * período 1–6 (bimestre), anexo (até 60) e código da conta (até 120) opcionais.
 *
 * Só importa módulos puros: testado diretamente pelo Playwright (e2e/fiscal.spec.ts).
 */
export interface FiltrosFiscal {
  municipio_ibge?: string;
  exercicio?: number;
  periodo?: number;
  anexo?: string;
  conta?: string;
}

export type CampoFiscal = keyof FiltrosFiscal;
export const CAMPOS_FISCAL: readonly CampoFiscal[] = [
  "municipio_ibge",
  "exercicio",
  "periodo",
  "anexo",
  "conta",
];

export const ROTULOS_FISCAL: Record<CampoFiscal, string> = {
  municipio_ibge: "Município (código IBGE)",
  exercicio: "Exercício",
  periodo: "Período (bimestre)",
  anexo: "Anexo do RREO",
  conta: "Código da conta",
};

export const EXERCICIO_MINIMO_FISCAL = 2000;
export const EXERCICIO_MAXIMO_FISCAL = 2100;

export type BrutosFiscal = Partial<Record<CampoFiscal, string>>;
export type ErrosFiscal = Partial<Record<CampoFiscal, string>>;

export function validarFiltrosFiscal(brutos: BrutosFiscal): {
  filtros: FiltrosFiscal;
  erros: ErrosFiscal;
} {
  const filtros: FiltrosFiscal = {};
  const erros: ErrosFiscal = {};

  const municipio = brutos.municipio_ibge?.trim();
  if (!municipio) erros.municipio_ibge = "Informe o código IBGE do município.";
  else if (!/^\d{7}$/.test(municipio)) erros.municipio_ibge = "O código IBGE tem 7 dígitos.";
  else filtros.municipio_ibge = municipio;

  const exercicio = brutos.exercicio?.trim();
  const ano = exercicio && /^\d{4}$/.test(exercicio) ? Number.parseInt(exercicio, 10) : Number.NaN;
  if (!exercicio) erros.exercicio = "Informe o exercício.";
  else if (!(ano >= EXERCICIO_MINIMO_FISCAL && ano <= EXERCICIO_MAXIMO_FISCAL)) {
    erros.exercicio = `Informe um ano entre ${EXERCICIO_MINIMO_FISCAL} e ${EXERCICIO_MAXIMO_FISCAL}.`;
  } else filtros.exercicio = ano;

  const periodo = brutos.periodo?.trim();
  if (periodo) {
    const numero = /^\d$/.test(periodo) ? Number.parseInt(periodo, 10) : Number.NaN;
    if (!(numero >= 1 && numero <= 6)) erros.periodo = "Escolha um bimestre de 1 a 6.";
    else filtros.periodo = numero;
  }

  const anexo = brutos.anexo?.trim().replace(/\s+/g, " ");
  if (anexo) {
    if (anexo.length > 60) erros.anexo = "Use no máximo 60 caracteres.";
    else filtros.anexo = anexo;
  }

  const conta = brutos.conta?.trim();
  if (conta) {
    if (conta.length > 120) erros.conta = "Use no máximo 120 caracteres.";
    else filtros.conta = conta;
  }

  return { filtros, erros };
}

/** Filtros completos para consultar? (município e exercício são obrigatórios na API) */
export function filtrosFiscaisCompletos(
  filtros: FiltrosFiscal,
): filtros is FiltrosFiscal & { municipio_ibge: string; exercicio: number } {
  return Boolean(filtros.municipio_ibge && filtros.exercicio);
}

export function lerFiltrosFiscalDaUrl(params: URLSearchParams): {
  filtros: FiltrosFiscal;
  invalidos: CampoFiscal[];
} {
  const brutos: BrutosFiscal = {};
  for (const campo of CAMPOS_FISCAL) {
    const valor = params.get(campo);
    if (valor !== null) brutos[campo] = valor;
  }
  const { filtros, erros } = validarFiltrosFiscal(brutos);
  // ausência de município/exercício não é "inválido": a tela pede que sejam informados
  const invalidos = CAMPOS_FISCAL.filter((campo) => erros[campo] && params.has(campo));
  return { filtros, invalidos };
}

export function filtrosFiscalParaParams(filtros: FiltrosFiscal): URLSearchParams {
  const params = new URLSearchParams();
  for (const campo of CAMPOS_FISCAL) {
    const valor = filtros[campo];
    if (valor !== undefined && valor !== "") params.set(campo, String(valor));
  }
  return params;
}

// ------------------------------------------------------------------ unidades e rótulos

export const UNIDADE_BRL = "BRL";

export function rotuloPeriodo(periodo: number): string {
  return `${periodo}º bimestre`;
}

/** "BRL" → reais; qualquer outra unidade é exibida pelo nome informado pela API. */
export function rotuloUnidade(unidade: string): string {
  if (unidade === UNIDADE_BRL) return "R$ (BRL)";
  if (unidade === "percentual") return "Percentual (%)";
  return unidade;
}

/**
 * Valor conforme a unidade da observação: BRL em reais, percentual em pontos percentuais.
 * null = não informado pela fonte (nunca zero).
 */
export function formatarValorFiscal(valor: string | null, unidade: string): string {
  if (!temValor(valor)) return NAO_INFORMADO;
  if (unidade === UNIDADE_BRL) return formatarMoeda(valor);
  if (unidade === "percentual") return formatarPercentual(valor);
  return `${valor} ${unidade}`;
}

const MOTIVOS_SEM_PER_CAPITA: Record<string, string> = {
  "unidade percentual": "Não se aplica: valor percentual",
  "valor não informado": "Valor não informado pela fonte",
  "população do exercício não informada": "População do exercício não informada pelo SICONFI",
};

/** Motivo (da API) de não haver per capita, em texto de exibição. */
export function descreverMotivoSemPerCapita(motivo: string | null): string {
  if (!motivo) return "Per capita não calculado";
  return MOTIVOS_SEM_PER_CAPITA[motivo] ?? motivo;
}

export interface ObservacaoBasica {
  exercicio: number;
  periodo: number;
  anexo: string;
  coluna: string;
  conta_codigo: string;
  conta: string | null;
  unidade: string;
  valor: string | null;
  populacao: number | null;
}

/** Valores distintos de uma propriedade, na ordem em que aparecem (ordem da fonte). */
export function distintos<T, K>(itens: readonly T[], chave: (item: T) => K): K[] {
  const vistos = new Set<K>();
  const saida: K[] = [];
  for (const item of itens) {
    const valor = chave(item);
    if (!vistos.has(valor)) {
      vistos.add(valor);
      saida.push(valor);
    }
  }
  return saida;
}

/**
 * Denominadores por exercício: a população é a informada pelo SICONFI para o MESMO exercício
 * (fórmula da API). Mais de um valor no mesmo exercício é exibido como está, sem escolher um.
 */
export function populacoesPorExercicio(
  observacoes: readonly ObservacaoBasica[],
): { exercicio: number; populacoes: (number | null)[] }[] {
  const mapa = new Map<number, (number | null)[]>();
  for (const obs of observacoes) {
    const lista = mapa.get(obs.exercicio) ?? [];
    if (!lista.includes(obs.populacao)) lista.push(obs.populacao);
    mapa.set(obs.exercicio, lista);
  }
  return [...mapa.entries()]
    .sort(([a], [b]) => a - b)
    .map(([exercicio, populacoes]) => ({ exercicio, populacoes }));
}
