import path from "node:path";

import type { NextConfig } from "next";

const apiInternalUrl = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:8000";

// CSP (etapa 15): tudo da própria origem; a API é alcançada pelo rewrite /api/v1 (mesma origem).
// 'unsafe-inline' em scripts é exigido pelo bootstrap do Next sem nonce — a CSP com nonce é a
// evolução prevista (pendência P31). 'unsafe-eval' só em desenvolvimento (React Refresh).
const desenvolvimento = process.env.NODE_ENV !== "production";
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${desenvolvimento ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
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
  // Mesma origem: o navegador fala só com o web; /api/v1 é repassado ao backend interno.
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${apiInternalUrl}/api/v1/:path*` }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
