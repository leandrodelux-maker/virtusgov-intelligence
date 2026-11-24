/**
 * Códigos de recuperação do MFA (P11), espelhando apps/api/src/virtusgov/security/recuperacao.py:
 * 10 códigos de uso único no formato `XXXXX-XXXXX` (alfabeto Crockford base32, sem I, L, O, U).
 * Na entrada, hífens, espaços e minúsculas são aceitos, e O/I/L são lidos como 0/1/1 (erros
 * comuns de digitação). A conferência real (HMAC, uso único) é do servidor — 400 `codigo_invalido`.
 *
 * Sem importações: o módulo é testado diretamente pelo Playwright (e2e/recuperacao-mfa.spec.ts).
 */
const ALFABETO = /^[0-9A-HJKMNP-TV-Z]{10}$/;
const TROCAS: Record<string, string> = { O: "0", I: "1", L: "1" };

/** Quantos códigos o servidor gera de cada vez. */
export const QUANTIDADE_CODIGOS = 10;

/** A partir de quantos códigos restantes a interface alerta para gerar novos. */
export const LIMITE_ALERTA_CODIGOS = 2;

/** "abcde fghjk" / "ABCDE-FGHJK" → "ABCDE-FGHJK"; null se não for um código bem formado. */
export function normalizarCodigoRecuperacao(valor: string): string | null {
  const limpo = valor
    .replace(/[\s-]/g, "")
    .toUpperCase()
    .replace(/[OIL]/g, (c) => TROCAS[c] ?? c);
  return ALFABETO.test(limpo) ? `${limpo.slice(0, 5)}-${limpo.slice(5)}` : null;
}

export function validarCodigoRecuperacao(valor: string): { codigo?: string; erro?: string } {
  if (!valor.trim()) return { erro: "Informe um dos seus códigos de recuperação." };
  const codigo = normalizarCodigoRecuperacao(valor);
  if (!codigo) {
    return {
      erro: "O código de recuperação tem 10 letras ou números, no formato XXXXX-XXXXX (o hífen é opcional).",
    };
  }
  return { codigo };
}

/** Situação dos códigos restantes para exibição (sem códigos ≠ poucos códigos). */
export function situacaoCodigos(restantes: number): "nenhum" | "poucos" | "suficientes" {
  if (restantes <= 0) return "nenhum";
  return restantes <= LIMITE_ALERTA_CODIGOS ? "poucos" : "suficientes";
}

/** Conteúdo do arquivo .txt baixado logo após gerar os códigos (exibidos uma única vez). */
export function textoArquivoCodigos(codigos: readonly string[], conta: string, geradosEm: string): string {
  return [
    "VirtusGov — códigos de recuperação da verificação em duas etapas",
    `Conta: ${conta}`,
    `Gerados em: ${geradosEm} (horário de Brasília)`,
    "",
    "Cada código funciona UMA única vez, no lugar do código do aplicativo autenticador.",
    "Gerar novos códigos invalida todos os anteriores. Guarde este arquivo em local seguro.",
    "",
    ...codigos.map((c, i) => `${String(i + 1).padStart(2, "0")}. ${c}`),
    "",
  ].join("\r\n");
}
