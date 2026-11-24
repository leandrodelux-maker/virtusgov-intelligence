import path from "node:path";

import type { NextConfig } from "next";

import { politicaSemNonce } from "./src/lib/csp";

const apiInternalUrl = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:8000";

// CSP (etapas 15 e 16, P31): as páginas HTML recebem do src/proxy.ts uma política com nonce por
// requisição (sem 'unsafe-inline' em scripts). Esta é a política de RESERVA, aplicada a todas as
// rotas e substituída pelo proxy nas páginas: também sem scripts inline. 'unsafe-eval' só em
// desenvolvimento (React Refresh). Chave em minúsculas, igual à definida pelo proxy.
const desenvolvimento = process.env.NODE_ENV !== "production";

const securityHeaders = [
  { key: "content-security-policy", value: politicaSemNonce(desenvolvimento) },
  // Navegadores só aplicam HSTS em respostas HTTPS (atrás do proxy do Coolify).
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  // Monorepo: rastreia arquivos a partir da raiz para o standalone incluir workspaces.
  outputFileTracingRoot: path.join(process.cwd(), "..", ".."),
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@virtusgov/contracts"],
  // Valores do BUILD usados só no servidor (src/lib/servidor.ts) quando o ambiente de execução
  // não define API_INTERNAL_URL/APP_BASE_URL (a imagem web recebe a URL da API como argumento
  // de build, como os rewrites). Nenhum é segredo; nenhum é lido por código do navegador.
  env: {
    VIRTUSGOV_API_INTERNA_BUILD: apiInternalUrl,
    VIRTUSGOV_URL_BASE_BUILD: process.env.APP_BASE_URL ?? "",
  },
  // Mesma origem: o navegador fala só com o web; /api/v1 é repassado ao backend interno.
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${apiInternalUrl}/api/v1/:path*` }];
  },
  // Obs.: respostas de rewrites externos (/api/v1) chegam com os cabeçalhos do backend — os daqui
  // e os do proxy não se aplicam a elas (verificado no Next 16.4).
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
