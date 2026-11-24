import { FUSO } from "./formatacao";

/**
 * Exercício financeiro selecionado no cabeçalho, persistido na URL (`?ano=`) e aplicado ao
 * radar de emendas. Limites espelham a validação da API (1990–2100).
 */
export const PARAMETRO_ANO = "ano";
export const ANO_MINIMO_API = 1990;
export const ANO_MAXIMO_API = 2100;
/** Primeiro exercício oferecido no seletor (o campo do radar aceita qualquer ano válido). */
const PRIMEIRO_ANO_SELETOR = 2014;

export function anoAtual(): number {
  const ano = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric" }).format(
    new Date(),
  );
  return Number.parseInt(ano, 10);
}

/** Exercícios do seletor: do ano corrente (horário de Brasília) até 2014. */
export function opcoesDeExercicio(): number[] {
  const atual = anoAtual();
  const anos: number[] = [];
  for (let ano = atual; ano >= PRIMEIRO_ANO_SELETOR; ano -= 1) anos.push(ano);
  return anos;
}

export function anoValido(valor: string | null | undefined): number | null {
  if (!valor || !/^\d{4}$/.test(valor)) return null;
  const ano = Number.parseInt(valor, 10);
  return ano >= ANO_MINIMO_API && ano <= ANO_MAXIMO_API ? ano : null;
}

/** Acrescenta `?ano=` a um link interno quando há exercício selecionado. */
export function comAno(href: string, ano: number | null): string {
  if (ano === null) return href;
  return `${href}${href.includes("?") ? "&" : "?"}${PARAMETRO_ANO}=${ano}`;
}
