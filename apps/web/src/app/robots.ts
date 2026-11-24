import type { MetadataRoute } from "next";

import { urlBase } from "@/lib/servidor";

// APP_BASE_URL é lido na execução (não no build)
export const dynamic = "force-dynamic";

/**
 * robots.txt (P36): só o portal público é rastreável, mais os arquivos estáticos do Next (CSS e
 * JS, para o buscador renderizar a página). O conteúdo do portal já vem no HTML (lido no
 * servidor), então a API não precisa ser rastreada. Todo o resto (área autenticada, telas de
 * acesso, API) fica bloqueado — e essas páginas também declaram noindex.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/portal/", "/_next/static/"],
        disallow: ["/"],
      },
    ],
    sitemap: new URL("/sitemap.xml", urlBase()).toString(),
  };
}
