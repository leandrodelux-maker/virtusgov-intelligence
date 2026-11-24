import { validarFormatoCnpj } from "./cnpj";
import { anoValido, ANO_MAXIMO_API, ANO_MINIMO_API } from "./exercicio";
import { formatarCnpj } from "./formatacao";
import { ufValida } from "./territorio";

/**
 * Filtros do radar de emendas. A URL é a fonte da verdade (`/emendas?ano=2025&uf=GO`), e as
 * regras espelham a validação da API (GET /api/v1/emendas) para não enviar valores que
 * resultariam em 422. Buscas salvas passam pela mesma validação (conteúdo não confiável).
 */
export interface FiltrosEmendas {
  ano?: number;
  codigo?: string;
  autor?: string;
  cnpj?: string;
  uf?: string;
  municipio_ibge?: string;
  acao?: string;
}

export type CampoFiltro = keyof FiltrosEmendas;

export const CAMPOS_FILTRO: readonly CampoFiltro[] = [
  "ano",
  "codigo",
  "autor",
  "cnpj",
  "uf",
  "municipio_ibge",
  "acao",
];

export const ROTULOS_FILTRO: Record<CampoFiltro, string> = {
  ano: "Exercício",
  codigo: "Código da emenda",
  autor: "Autor",
  cnpj: "CNPJ do favorecido",
  uf: "UF do favorecido",
  municipio_ibge: "Município (código IBGE)",
  acao: "Ação orçamentária",
};

export type ValoresBrutos = Partial<Record<CampoFiltro, string>>;
export type ErrosFiltro = Partial<Record<CampoFiltro, string>>;

/** Valida valores digitados (ou vindos da URL/busca salva) e devolve filtros normalizados. */
export function validarFiltros(brutos: ValoresBrutos): {
  filtros: FiltrosEmendas;
  erros: ErrosFiltro;
} {
  const filtros: FiltrosEmendas = {};
  const erros: ErrosFiltro = {};

  const ano = brutos.ano?.trim();
  if (ano) {
    const valido = anoValido(ano);
    if (valido === null) erros.ano = `Informe um ano entre ${ANO_MINIMO_API} e ${ANO_MAXIMO_API}.`;
    else filtros.ano = valido;
  }

  // código completo (202571100002) ou autor+número (71100002): só algarismos, 8 a 20 (padrão da
  // API); espaços, pontos, barras e hífens colados são ignorados
  const codigo = brutos.codigo?.trim().replace(/[\s./-]/g, "");
  if (codigo) {
    if (!/^\d{8,20}$/.test(codigo)) {
      erros.codigo = "Informe o código completo (ex.: 202571100002) ou autor e número (8 dígitos, ex.: 71100002).";
    } else filtros.codigo = codigo;
  }

  const autor = brutos.autor?.trim().replace(/\s+/g, " ");
  if (autor) {
    if (autor.length < 2) erros.autor = "Informe ao menos 2 caracteres.";
    else if (autor.length > 120) erros.autor = "Use no máximo 120 caracteres.";
    else filtros.autor = autor;
  }

  // CNPJ numérico ou alfanumérico: só o formato (a API valida o mesmo padrão; a fonte pode ter
  // registros com DV incorreto). Vai à API em maiúsculas e sem pontuação.
  const cnpj = brutos.cnpj?.trim();
  if (cnpj) {
    const resultado = validarFormatoCnpj(cnpj);
    if (!resultado.ok) erros.cnpj = resultado.erro;
    else filtros.cnpj = resultado.cnpj;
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

  const acao = brutos.acao?.trim().toUpperCase();
  if (acao) {
    if (!/^[0-9A-Z]{4}$/.test(acao)) erros.acao = "A ação tem 4 caracteres (ex.: 2E89).";
    else filtros.acao = acao;
  }

  return { filtros, erros };
}

/** Lê os filtros da URL; valores inválidos são descartados e reportados. */
export function lerFiltrosDaUrl(params: URLSearchParams): {
  filtros: FiltrosEmendas;
  invalidos: CampoFiltro[];
} {
  const brutos: ValoresBrutos = {};
  for (const campo of CAMPOS_FILTRO) {
    const valor = params.get(campo);
    if (valor !== null) brutos[campo] = valor;
  }
  const { filtros, erros } = validarFiltros(brutos);
  return { filtros, invalidos: CAMPOS_FILTRO.filter((c) => erros[c]) };
}

/** Converte um objeto não confiável (ex.: filtros de busca salva) em filtros válidos. */
export function filtrosDeObjeto(objeto: Record<string, unknown>): FiltrosEmendas {
  const brutos: ValoresBrutos = {};
  for (const campo of CAMPOS_FILTRO) {
    const valor = objeto[campo];
    if (typeof valor === "string" || typeof valor === "number") brutos[campo] = String(valor);
  }
  return validarFiltros(brutos).filtros;
}

/** Parâmetros de consulta na ordem canônica (mesma ordem para URL, API e exportação). */
export function filtrosParaParams(filtros: FiltrosEmendas): URLSearchParams {
  const params = new URLSearchParams();
  for (const campo of CAMPOS_FILTRO) {
    const valor = filtros[campo];
    if (valor !== undefined && valor !== "") params.set(campo, String(valor));
  }
  return params;
}

export function temFiltros(filtros: FiltrosEmendas): boolean {
  return CAMPOS_FILTRO.some((c) => filtros[c] !== undefined);
}

export function filtrosIguais(a: FiltrosEmendas, b: FiltrosEmendas): boolean {
  return filtrosParaParams(a).toString() === filtrosParaParams(b).toString();
}

/** Descrição legível ("Exercício: 2025", "UF do favorecido: GO", ...). */
export function descreverFiltros(filtros: FiltrosEmendas): string[] {
  return CAMPOS_FILTRO.flatMap((campo) => {
    const valor = filtros[campo];
    if (valor === undefined) return [];
    const texto = campo === "cnpj" ? formatarCnpj(String(valor)) : String(valor);
    return [`${ROTULOS_FILTRO[campo]}: ${texto}`];
  });
}

export const URL_EXPORTACAO = "/api/v1/emendas/exportar";

/** Link da exportação CSV com exatamente os filtros aplicados. */
export function urlExportacao(filtros: FiltrosEmendas): string {
  const consulta = filtrosParaParams(filtros).toString();
  return consulta ? `${URL_EXPORTACAO}?${consulta}` : URL_EXPORTACAO;
}
