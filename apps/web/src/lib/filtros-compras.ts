import { dataIsoValida, formatarData } from "./formatacao";
import { ufValida } from "./territorio";

/**
 * Filtros da pesquisa de preços (GET /api/v1/precos/pesquisa) e da lista de contratações
 * (GET /api/v1/contratacoes). A URL é a fonte da verdade e as regras espelham a validação da
 * API (termo 3–120, unidade até 30, UF, IBGE com 7 dígitos, datas ISO e modalidade 1–999)
 * para não enviar valores que resultariam em 422.
 *
 * Só importa módulos puros: testado diretamente pelo Playwright (e2e/compras.spec.ts).
 */
export interface FiltrosPrecos {
  termo?: string;
  unidade?: string;
  uf?: string;
  municipio_ibge?: string;
  desde?: string;
  ate?: string;
  modalidade?: number;
}

export type CampoPreco = keyof FiltrosPrecos;

export const CAMPOS_PRECOS: readonly CampoPreco[] = [
  "termo",
  "unidade",
  "uf",
  "municipio_ibge",
  "desde",
  "ate",
  "modalidade",
];

export const ROTULOS_PRECOS: Record<CampoPreco, string> = {
  termo: "Descrição do item",
  unidade: "Unidade de medida",
  uf: "UF",
  municipio_ibge: "Município (código IBGE)",
  desde: "Publicado a partir de",
  ate: "Publicado até",
  modalidade: "Modalidade (código PNCP)",
};

export type BrutosPrecos = Partial<Record<CampoPreco, string>>;
export type ErrosPrecos = Partial<Record<CampoPreco, string>>;

const espacos = (valor: string | undefined) => valor?.trim().replace(/\s+/g, " ") ?? "";

export function validarFiltrosPrecos(brutos: BrutosPrecos): {
  filtros: FiltrosPrecos;
  erros: ErrosPrecos;
} {
  const filtros: FiltrosPrecos = {};
  const erros: ErrosPrecos = {};

  const termo = espacos(brutos.termo);
  if (!termo) erros.termo = "Informe a descrição do item (ao menos 3 caracteres).";
  else if (termo.length < 3) erros.termo = "Informe ao menos 3 caracteres.";
  else if (termo.length > 120) erros.termo = "Use no máximo 120 caracteres.";
  else if (!/[\p{L}\p{N}]/u.test(termo)) erros.termo = "Use letras ou números na descrição.";
  else filtros.termo = termo;

  const unidade = espacos(brutos.unidade);
  if (unidade) {
    if (unidade.length > 30) erros.unidade = "Use no máximo 30 caracteres.";
    else filtros.unidade = unidade;
  }

  const uf = brutos.uf?.trim().toUpperCase();
  if (uf) {
    if (!ufValida(uf)) erros.uf = "Selecione uma UF válida.";
    else filtros.uf = uf;
  }

  const municipio = brutos.municipio_ibge?.trim();
  if (municipio) {
    if (!/^\d{7}$/.test(municipio)) erros.municipio_ibge = "O código IBGE tem 7 dígitos.";
    else filtros.municipio_ibge = municipio;
  }

  const desde = brutos.desde?.trim();
  if (desde) {
    if (!dataIsoValida(desde)) erros.desde = "Informe uma data válida.";
    else filtros.desde = desde;
  }
  const ate = brutos.ate?.trim();
  if (ate) {
    if (!dataIsoValida(ate)) erros.ate = "Informe uma data válida.";
    else if (filtros.desde && ate < filtros.desde) {
      erros.ate = "A data final deve ser igual ou posterior à inicial.";
    } else filtros.ate = ate;
  }

  const modalidade = brutos.modalidade?.trim();
  if (modalidade) {
    const numero = /^\d{1,3}$/.test(modalidade) ? Number.parseInt(modalidade, 10) : Number.NaN;
    if (!(numero >= 1 && numero <= 999)) erros.modalidade = "Informe um código entre 1 e 999.";
    else filtros.modalidade = numero;
  }

  return { filtros, erros };
}

/** Lê os filtros da URL; valores inválidos são descartados e reportados (exceto termo ausente). */
export function lerFiltrosPrecosDaUrl(params: URLSearchParams): {
  filtros: FiltrosPrecos;
  invalidos: CampoPreco[];
} {
  const brutos: BrutosPrecos = {};
  for (const campo of CAMPOS_PRECOS) {
    const valor = params.get(campo);
    if (valor !== null) brutos[campo] = valor;
  }
  const { filtros, erros } = validarFiltrosPrecos(brutos);
  const invalidos = CAMPOS_PRECOS.filter(
    (campo) => erros[campo] && (campo !== "termo" || params.has("termo")),
  );
  return { filtros, invalidos };
}

/** Parâmetros na ordem canônica (mesma ordem para URL, API e exportação CSV). */
export function filtrosPrecosParaParams(filtros: FiltrosPrecos): URLSearchParams {
  const params = new URLSearchParams();
  for (const campo of CAMPOS_PRECOS) {
    const valor = filtros[campo];
    if (valor !== undefined && valor !== "") params.set(campo, String(valor));
  }
  return params;
}

export const URL_PESQUISA_CSV = "/api/v1/precos/pesquisa.csv";

/** Link da exportação CSV com exatamente os filtros aplicados na tela. */
export function urlPesquisaCsv(filtros: FiltrosPrecos): string {
  return `${URL_PESQUISA_CSV}?${filtrosPrecosParaParams(filtros).toString()}`;
}

export function descreverFiltroPreco(campo: CampoPreco, filtros: FiltrosPrecos): string | null {
  const valor = filtros[campo];
  if (valor === undefined || valor === "") return null;
  const texto = campo === "desde" || campo === "ate" ? formatarData(String(valor)) : String(valor);
  return `${ROTULOS_PRECOS[campo]}: ${texto}`;
}

// ------------------------------------------------------------------ contratações (PNCP)

export interface FiltrosContratacoes {
  municipio_ibge?: string;
  uf?: string;
  limit?: number;
}

/** A API aceita 1–200 (padrão 50) e não pagina: a lista mostra as N mais recentes. */
export const LIMITES_CONTRATACOES = [50, 100, 200] as const;
export const LIMITE_PADRAO_CONTRATACOES = 50;

export function validarFiltrosContratacoes(brutos: {
  municipio_ibge?: string;
  uf?: string;
  limit?: string;
}): { filtros: FiltrosContratacoes; erros: Partial<Record<keyof FiltrosContratacoes, string>> } {
  const filtros: FiltrosContratacoes = {};
  const erros: Partial<Record<keyof FiltrosContratacoes, string>> = {};
  const municipio = brutos.municipio_ibge?.trim();
  if (municipio) {
    if (!/^\d{7}$/.test(municipio)) erros.municipio_ibge = "O código IBGE tem 7 dígitos.";
    else filtros.municipio_ibge = municipio;
  }
  const uf = brutos.uf?.trim().toUpperCase();
  if (uf) {
    if (!ufValida(uf)) erros.uf = "Selecione uma UF válida.";
    else filtros.uf = uf;
  }
  const limite = brutos.limit?.trim();
  if (limite) {
    const numero = /^\d{1,3}$/.test(limite) ? Number.parseInt(limite, 10) : Number.NaN;
    if (!(numero >= 1 && numero <= 200)) erros.limit = "Informe um limite entre 1 e 200.";
    else if (numero !== LIMITE_PADRAO_CONTRATACOES) filtros.limit = numero;
  }
  return { filtros, erros };
}

export function filtrosContratacoesParaParams(filtros: FiltrosContratacoes): URLSearchParams {
  const params = new URLSearchParams();
  if (filtros.municipio_ibge) params.set("municipio_ibge", filtros.municipio_ibge);
  if (filtros.uf) params.set("uf", filtros.uf);
  if (filtros.limit && filtros.limit !== LIMITE_PADRAO_CONTRATACOES) {
    params.set("limit", String(filtros.limit));
  }
  return params;
}
