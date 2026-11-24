import path from "node:path";

import type { NextConfig } from "next";

const apiInternalUrl = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:8000";

const securityHeaders = [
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
