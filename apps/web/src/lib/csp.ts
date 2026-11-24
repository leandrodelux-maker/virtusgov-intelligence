/**
 * Content Security Policy (P31). Páginas HTML recebem, do `src/proxy.ts`, uma CSP com nonce
 * gerado a cada requisição: `script-src 'self' 'nonce-…' 'strict-dynamic'`, sem
 * 'unsafe-inline' (o Next aplica o nonce aos próprios scripts na renderização dinâmica, e o
 * layout raiz o repassa ao script de preferências). As demais rotas (arquivos estáticos,
 * respostas da API pelo rewrite) recebem a política de `next.config.ts`, também sem scripts
 * inline. 'unsafe-eval' só em desenvolvimento (o React o usa para reconstruir pilhas de erro).
 *
 * Sem importações: testado diretamente pelo Playwright (e2e/seguranca-cabecalhos.spec.ts).
 */

/** Diretivas comuns às duas políticas (iguais às da etapa 15). */
const DIRETIVAS_BASE = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
] as const;

function montar(scriptSrc: string): string {
  const [primeira, ...demais] = DIRETIVAS_BASE;
  return [primeira, scriptSrc, ...demais].join("; ");
}

/** Política das páginas HTML (com nonce por requisição). */
export function politicaComNonce(nonce: string, desenvolvimento: boolean): string {
  return montar(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${desenvolvimento ? " 'unsafe-eval'" : ""}`);
}

/** Política de reserva (rotas fora do proxy): nenhum script inline é permitido. */
export function politicaSemNonce(desenvolvimento: boolean): string {
  return montar(`script-src 'self'${desenvolvimento ? " 'unsafe-eval'" : ""}`);
}

/** Nonce de 128 bits em base64 (Web Crypto: disponível no Node e no runtime do proxy). */
export function gerarNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binario = "";
  for (const byte of bytes) binario += String.fromCharCode(byte);
  return btoa(binario);
}
