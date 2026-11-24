/**
 * Validação de CNPJ no cliente com a MESMA regra do backend
 * (apps/api/src/virtusgov/documentos.py › normalizar_cnpj).
 *
 * CNPJ alfanumérico (IN RFB 2.229/2024, em vigor desde 27/07/2026): 12 caracteres em [0-9A-Z]
 * seguidos de 2 dígitos verificadores numéricos. Remove ".", "-", "/" e espaços, converte para
 * MAIÚSCULAS, recusa todos os caracteres iguais (ex.: 00000000000000) e confere os dois DV
 * (módulo 11, pesos 2 a 9 da direita para a esquerda; cada caractere vale "código ASCII − 48":
 * 0–9 valem 0–9, A vale 17 … Z vale 42). Para CNPJs só com algarismos o resultado é idêntico ao
 * cálculo tradicional. Exemplo oficial (manual Serpro/Receita): 12.ABC.345/01DE-35.
 *
 * A validação aqui só evita uma requisição inútil: a regra final é do servidor
 * (422 `cnpj_invalido`). O valor devolvido já vai à API normalizado (maiúsculas, sem pontuação).
 *
 * Sem importações: o módulo é testado diretamente pelo Playwright (e2e/fornecedores.spec.ts).
 */
const PESOS_1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const PESOS_2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;

/** Mesmo padrão de `PADRAO_CNPJ` no backend (rotas e restrições do banco). */
export const PADRAO_CNPJ = /^[0-9A-Z]{12}[0-9]{2}$/;

/** Até 18 caracteres com a máscara (12.ABC.345/01DE-35); folga para espaços colados. */
export const MAX_CARACTERES_CNPJ = 20;

export const MENSAGEM_FORMATO_CNPJ =
  "O CNPJ deve ter 14 caracteres: 12 letras ou números seguidos de 2 dígitos verificadores (pontos, barra e hífen são opcionais).";

function digitoVerificador(base: string, pesos: readonly number[]): number {
  let soma = 0;
  pesos.forEach((peso, indice) => {
    soma += (base.charCodeAt(indice) - 48) * peso;
  });
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** Remove pontuação e espaços e converte para maiúsculas ("12.abc.345/01de-35" → "12ABC34501DE35"). */
export function limparCnpj(valor: string): string {
  return valor.replace(/[.\-/\s]/g, "").toUpperCase();
}

export type ResultadoCnpj = { ok: true; cnpj: string } | { ok: false; erro: string };

/**
 * Só o formato (12 caracteres [0-9A-Z] + 2 dígitos), sem conferir os DV — para filtros de
 * consulta, que a API valida pelo mesmo padrão (a fonte pode ter registros com DV incorreto).
 */
export function validarFormatoCnpj(valor: string): ResultadoCnpj {
  const cnpj = limparCnpj(valor);
  if (!cnpj) return { ok: false, erro: "Informe o CNPJ." };
  if (!PADRAO_CNPJ.test(cnpj)) return { ok: false, erro: MENSAGEM_FORMATO_CNPJ };
  return { ok: true, cnpj };
}

/** Formato e dígitos verificadores (mesma regra de `normalizar_cnpj` no backend). */
export function validarCnpj(valor: string): ResultadoCnpj {
  const formato = validarFormatoCnpj(valor);
  if (!formato.ok) return formato;
  const { cnpj } = formato;
  if (new Set(cnpj).size === 1) return { ok: false, erro: "CNPJ inválido." };
  if (
    digitoVerificador(cnpj.slice(0, 12), PESOS_1) !== Number(cnpj.charAt(12)) ||
    digitoVerificador(cnpj.slice(0, 13), PESOS_2) !== Number(cnpj.charAt(13))
  ) {
    return { ok: false, erro: "CNPJ inválido: os dígitos verificadores não conferem." };
  }
  return { ok: true, cnpj };
}
