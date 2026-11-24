import { formatarUsd } from "./formatacao";
import { compararDecimais, converterValorBrasileiro } from "./valores";

/**
 * Assistente IA documental: regras do cliente espelhando o contrato (PerguntaIn, ConfiguracaoIn,
 * RevisaoRespostaIA) e apps/api/src/virtusgov/api/routes/ia.py. O servidor continua sendo a
 * regra final (422, 403 `ia_desabilitada`/`politica_desatualizada`, 409 `limite_do_plano`, 429).
 *
 * A IA não autoriza despesas, não aprova planos e não substitui parecer jurídico/contábil:
 * nenhum texto desta interface afirma o contrário.
 *
 * Só importa módulos puros: testado diretamente pelo Playwright (e2e/assistente-ia.spec.ts).
 */
export const CLASSIFICACOES = [
  "confirmado",
  "preliminar",
  "inferencia",
  "pendente",
  "nao_encontrado",
  "requer_revisao_juridica",
] as const;
export type Classificacao = (typeof CLASSIFICACOES)[number];

/**
 * Rótulo de uma classificação. Os textos vêm de GET /ia/politica (`classificacoes`); enquanto
 * não chegam (ou para um código novo), mostra o próprio código — nunca um texto inventado.
 */
export function rotuloClassificacao(
  codigo: string,
  rotulos: Record<string, string> | null | undefined,
): string {
  return rotulos?.[codigo] ?? codigo;
}

export type VarianteSelo = "sucesso" | "aviso" | "erro" | "info" | "neutro";

/** Tom do selo (a cor nunca é a única pista: o selo sempre traz ícone e texto). */
export function varianteClassificacao(codigo: string): VarianteSelo {
  switch (codigo) {
    case "confirmado":
      return "sucesso";
    case "preliminar":
    case "inferencia":
      return "info";
    case "pendente":
    case "requer_revisao_juridica":
      return "aviso";
    default:
      return "neutro";
  }
}

// ------------------------------------------------------------------ pergunta

export const PERGUNTA_MIN = 3;
export const PERGUNTA_MAX = 2000;
export const REVISAO_MIN = 3;
export const REVISAO_MAX = 2000;

export type Resultado<T> = { ok: true; valor: T } | { ok: false; erro: string };

/** PerguntaIn.pergunta: 3 a 2000 caracteres (o servidor também remove espaços das pontas). */
export function validarPergunta(texto: string): Resultado<string> {
  const pergunta = texto.trim();
  if (!pergunta) return { ok: false, erro: "Escreva a sua pergunta." };
  if (pergunta.length < PERGUNTA_MIN) {
    return { ok: false, erro: `A pergunta deve ter ao menos ${PERGUNTA_MIN} caracteres.` };
  }
  if (pergunta.length > PERGUNTA_MAX) {
    return { ok: false, erro: `A pergunta deve ter no máximo ${PERGUNTA_MAX} caracteres.` };
  }
  return { ok: true, valor: pergunta };
}

/** RevisaoRespostaIA.nota: obrigatória, 3 a 2000 caracteres. */
export function validarNotaRevisao(texto: string): Resultado<string> {
  const nota = texto.trim();
  if (nota.length < REVISAO_MIN) {
    return { ok: false, erro: "Descreva a revisão (ao menos 3 caracteres): o que foi conferido e a conclusão." };
  }
  if (nota.length > REVISAO_MAX) {
    return { ok: false, erro: `A nota deve ter no máximo ${REVISAO_MAX} caracteres.` };
  }
  return { ok: true, valor: nota };
}

// ------------------------------------------------------------------ configuração

/** Teto do contrato (ConfiguracaoIn.orcamento_mensal_usd ≤ 100000). */
export const ORCAMENTO_IA_MAXIMO = "100000.00";

export interface BrutosConfiguracaoIA {
  habilitada: boolean;
  aceite: boolean;
  /** Valor digitado em dólares, no formato brasileiro ("50,00"). */
  orcamento: string;
}

export interface CorpoConfiguracaoIA {
  habilitada: boolean;
  aceite_politica: boolean;
  orcamento_mensal_usd: string;
}

/**
 * ConfiguracaoIn: habilitar exige o aceite da política vigente; o orçamento mensal (USD) vai
 * como string decimal com 2 casas. `limitePlano` (max_orcamento_ia_usd do plano), quando
 * conhecido, evita o 409 `limite_do_plano` do banco.
 */
export function validarConfiguracaoIA(
  brutos: BrutosConfiguracaoIA,
  limitePlano?: string | null,
): { erros: { aceite?: string; orcamento?: string }; dados?: CorpoConfiguracaoIA } {
  const erros: { aceite?: string; orcamento?: string } = {};
  if (brutos.habilitada && !brutos.aceite) {
    erros.aceite = "Para habilitar o assistente, leia e aceite a política de uso vigente.";
  }
  const valor = converterValorBrasileiro(brutos.orcamento, { permitirZero: true });
  if (!valor.ok) {
    erros.orcamento = valor.erro;
  } else if (compararDecimais(valor.valor, ORCAMENTO_IA_MAXIMO) === 1) {
    erros.orcamento = "O orçamento mensal aceito vai até US$ 100.000,00.";
  } else if (limitePlano && compararDecimais(valor.valor, limitePlano) === 1) {
    erros.orcamento = `Acima do limite de orçamento de IA do plano (${formatarUsd(limitePlano)}).`;
  }
  if (erros.aceite || erros.orcamento || !valor.ok) return { erros };
  return {
    erros,
    dados: {
      habilitada: brutos.habilitada,
      aceite_politica: brutos.aceite,
      orcamento_mensal_usd: valor.valor,
    },
  };
}

/** "50.00" (API) → "50,00" (campo em formato brasileiro, sem separador de milhar). */
export function decimalParaCampo(valor: string | null | undefined): string {
  if (!valor) return "";
  return valor.trim().replace(".", ",");
}

export type SituacaoPolitica = "nao_aceita" | "desatualizada" | "vigente";

/** Situação do aceite: nenhum, de versão anterior (novo aceite necessário) ou da vigente. */
export function situacaoPolitica(config: {
  politica_versao: string | null;
  politica_atual: string;
}): SituacaoPolitica {
  if (!config.politica_versao) return "nao_aceita";
  return config.politica_versao === config.politica_atual ? "vigente" : "desatualizada";
}

// ------------------------------------------------------------------ citações

/**
 * Link de uma citação só se for http(s) absoluto: evita `javascript:`/`data:` vindos de um
 * documento ou de uma fonte (conteúdo não confiável).
 */
export function urlSegura(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const alvo = new URL(url);
    return alvo.protocol === "https:" || alvo.protocol === "http:" ? alvo.toString() : null;
  } catch {
    return null;
  }
}

const TIPOS_CITACAO: Record<string, string> = {
  documento: "Documento",
  dado_oficial: "Dado oficial",
  dossie: "Registro do dossiê",
};

export function rotuloTipoCitacao(tipo: string): string {
  return TIPOS_CITACAO[tipo] ?? tipo;
}

/** "Documento · versão 2 · página 3" (só o que a citação informa). */
export function descreverOrigemCitacao(citacao: {
  tipo: string;
  versao?: number | null;
  pagina?: number | null;
}): string {
  const partes = [rotuloTipoCitacao(citacao.tipo)];
  if (citacao.versao != null) partes.push(`versão ${citacao.versao}`);
  if (citacao.pagina != null) partes.push(`página ${citacao.pagina}`);
  return partes.join(" · ");
}

const PROVEDORES: Record<string, string> = { anthropic: "Anthropic" };

export function rotuloProvedor(provedor: string | null | undefined): string {
  if (!provedor) return "nenhum";
  return PROVEDORES[provedor] ?? provedor;
}
