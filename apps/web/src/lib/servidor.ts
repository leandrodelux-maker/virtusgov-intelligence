/**
 * Utilitários SOMENTE do servidor (metadados, sitemap, robots e leitura do portal público).
 * Nunca importe este módulo em componentes "use client": as URLs internas não vão ao navegador.
 */

const API_PADRAO = "http://127.0.0.1:8000";
const BASE_PADRAO = "http://localhost:3000";

/** Origem interna da API (execução → valor do build → padrão local), sem barra final. */
export function urlApiInterna(): string {
  const valor = process.env.API_INTERNAL_URL || process.env.VIRTUSGOV_API_INTERNA_BUILD || API_PADRAO;
  return valor.replace(/\/+$/, "");
}

/** Só a origem de uma URL http(s) válida; qualquer outro valor é descartado. */
function origemValida(valor: string | undefined): URL | null {
  if (!valor?.trim()) return null;
  try {
    const url = new URL(valor.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? new URL(url.origin) : null;
  } catch {
    return null;
  }
}

/**
 * URL pública do serviço web (APP_BASE_URL), base de canonical, Open Graph, robots e sitemap.
 * Nunca deriva do cabeçalho Host (que o cliente controla); sem configuração, usa o endereço
 * local de desenvolvimento.
 */
export function urlBase(): URL {
  return (
    origemValida(process.env.APP_BASE_URL) ??
    origemValida(process.env.VIRTUSGOV_URL_BASE_BUILD) ??
    new URL(BASE_PADRAO)
  );
}
