import type { MetadataRoute } from "next";

import { listarPortais } from "@/lib/portal-servidor";
import { urlBase } from "@/lib/servidor";

// rota sempre dinâmica (APP_BASE_URL lido na execução, não no build); a lista de portais fica no
// cache de dados por ~1 h (fetch com `next.revalidate: 3600` em listarPortais)
export const revalidate = 0;

/**
 * sitemap.xml (P36): um endereço por portal com publicações no ar
 * (GET {API_INTERNAL_URL}/api/v1/publico/portais, resposta guardada por ~1 h). Falha da API
 * → sitemap vazio (nunca erro). Nada privado: só slug e data da última publicação.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = urlBase();
  const portais = await listarPortais();
  return portais.map((p) => ({
    url: new URL(`/portal/${encodeURIComponent(p.slug)}`, base).toString(),
    lastModified: new Date(p.atualizado_em),
    changeFrequency: "weekly",
  }));
}
