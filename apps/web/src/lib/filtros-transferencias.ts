import { validarFormatoCnpj } from "./cnpj";
import { anoValido, ANO_MAXIMO_API, ANO_MINIMO_API } from "./exercicio";
import { formatarCnpj } from "./formatacao";
import { ufValida } from "./territorio";

/**
 * Transferências especiais ("emendas PIX") — planos de ação do Transferegov (dados abertos).
 * Filtros na URL (`/transferencias-especiais?cnpj=02321909000177`) espelham a validação de
 * GET /api/v1/transferencias-especiais para não enviar valores que resultariam em 422; leitura
 * do plano de trabalho (objeto livre da fonte) com tipos conferidos. Só importa módulos puros:
 * testado diretamente pelo Playwright (e2e/transferencias-especiais.spec.ts).
 */

export const RESSALVAS_PLANO_ACAO = [
  "Plano declarado pelo ente no Transferegov; não é comprovação de execução.",
  "Não contém dados bancários.",
] as const;

export interface FiltrosPlanos {
  cnpj?: string;
  uf?: string;
  ano?: number;
  codigo_emenda?: string;
}

export type CampoFiltroPlano = keyof FiltrosPlanos;
export const CAMPOS_FILTRO_PLANOS: readonly CampoFiltroPlano[] = ["cnpj", "uf", "ano", "codigo_emenda"];

export const ROTULOS_FILTRO_PLANOS: Record<CampoFiltroPlano, string> = {
  cnpj: "CNPJ do beneficiário",
  uf: "UF",
  ano: "Ano",
  codigo_emenda: "Código da emenda",
};

export type BrutosPlanos = Partial<Record<CampoFiltroPlano, string>>;
export type ErrosPlanos = Partial<Record<CampoFiltroPlano, string>>;

export function validarFiltrosPlanos(brutos: BrutosPlanos): { filtros: FiltrosPlanos; erros: ErrosPlanos } {
  const filtros: FiltrosPlanos = {};
  const erros: ErrosPlanos = {};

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

  const ano = brutos.ano?.trim();
  if (ano) {
    const valido = anoValido(ano);
    if (valido === null) erros.ano = `Informe um ano entre ${ANO_MINIMO_API} e ${ANO_MAXIMO_API}.`;
    else filtros.ano = valido;
  }

  const codigo = brutos.codigo_emenda?.trim().replace(/[\s./-]/g, "");
  if (codigo) {
    if (!/^\d{8,20}$/.test(codigo)) {
      erros.codigo_emenda =
        "Informe o código completo da emenda (ex.: 202639000018) ou autor e número (8 dígitos, ex.: 39000018).";
    } else filtros.codigo_emenda = codigo;
  }

  return { filtros, erros };
}

export function lerFiltrosPlanosDaUrl(params: URLSearchParams): { filtros: FiltrosPlanos; invalidos: CampoFiltroPlano[] } {
  const brutos: BrutosPlanos = {};
  for (const campo of CAMPOS_FILTRO_PLANOS) {
    const valor = params.get(campo);
    if (valor !== null) brutos[campo] = valor;
  }
  const { filtros, erros } = validarFiltrosPlanos(brutos);
  return { filtros, invalidos: CAMPOS_FILTRO_PLANOS.filter((c) => erros[c]) };
}

/** Parâmetros na ordem canônica (mesma ordem para a URL e para a API). */
export function filtrosPlanosParaParams(filtros: FiltrosPlanos): URLSearchParams {
  const params = new URLSearchParams();
  for (const campo of CAMPOS_FILTRO_PLANOS) {
    const valor = filtros[campo];
    if (valor !== undefined && valor !== "") params.set(campo, String(valor));
  }
  return params;
}

export function temFiltrosPlanos(filtros: FiltrosPlanos): boolean {
  return CAMPOS_FILTRO_PLANOS.some((c) => filtros[c] !== undefined);
}

export function descreverFiltroPlano(campo: CampoFiltroPlano, filtros: FiltrosPlanos): string | null {
  const valor = filtros[campo];
  if (valor === undefined) return null;
  const texto = campo === "cnpj" ? formatarCnpj(String(valor)) : String(valor);
  return `${ROTULOS_FILTRO_PLANOS[campo]}: ${texto}`;
}

// ------------------------------------------------------------------ plano de trabalho (objeto livre)

export interface PlanoTrabalhoLido {
  situacao: string | null;
  inicio: string | null;
  fim: string | null;
  prazoMeses: number | null;
  classificacaoOrcamentaria: string | null;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

/** "2024-12-12T00:00:00" → "2024-12-12" (data de negócio, sem conversão de fuso). */
function dataDeNegocio(valor: unknown): string | null {
  const t = texto(valor);
  const partes = t ? /^(\d{4}-\d{2}-\d{2})/.exec(t) : null;
  return partes ? (partes[1] ?? null) : null;
}

/**
 * Lê só os campos conhecidos do plano de trabalho do Transferegov, com tipo conferido. Campo
 * ausente vira null ("Não informado"), nunca zero.
 */
export function lerPlanoTrabalho(plano: Record<string, unknown> | null | undefined): PlanoTrabalhoLido {
  const prazo = plano?.prazo_execucao_meses_plano_trabalho;
  return {
    situacao: texto(plano?.situacao_plano_trabalho),
    inicio: dataDeNegocio(plano?.data_inicio_execucao_plano_trabalho),
    fim: dataDeNegocio(plano?.data_fim_execucao_plano_trabalho),
    prazoMeses: typeof prazo === "number" && Number.isInteger(prazo) && prazo >= 0 ? prazo : null,
    classificacaoOrcamentaria: texto(plano?.classificacao_orcamentaria_pt),
  };
}

/** Situação como a fonte registra, só trocando "_" por espaço ("CONCLUIDO_NT_TCU" → "CONCLUIDO NT TCU"). */
export function rotuloSituacaoFonte(valor: string | null | undefined): string | null {
  const t = texto(valor);
  return t ? t.replace(/_/g, " ") : null;
}
