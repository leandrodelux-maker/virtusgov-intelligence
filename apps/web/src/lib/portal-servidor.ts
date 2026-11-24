import type { components } from "@virtusgov/contracts";
import type { Metadata } from "next";
import { cache } from "react";

import { formatarInstante } from "./formatacao";
import { rotuloTipo, slugValido } from "./regras-saas";
import { urlApiInterna } from "./servidor";

/**
 * Portal público no SERVIDOR (P36: portal indexável): a mesma leitura pública do navegador
 * (GET /api/v1/publico/{slug}, sem sessão), feita uma vez por requisição para os metadados
 * (title, description, canonical, Open Graph) e para entregar o conteúdo já no HTML. Falha da
 * API não quebra a página: o navegador consulta de novo e mostra os estados de erro.
 */
export type PortalPublico = components["schemas"]["PortalOrganizacao"];
export type PortalResumo = components["schemas"]["PortalResumo"];

export type LeituraPortal =
  | { tipo: "ok"; portal: PortalPublico; consultadoEm: number }
  | { tipo: "inexistente" }
  | { tipo: "falha" };

const TEMPO_LIMITE_MS = 3_000;
const SITE = "VirtusGov Intelligence";

function pareceDePortal(valor: unknown): valor is PortalPublico {
  if (typeof valor !== "object" || valor === null) return false;
  const v = valor as Record<string, unknown>;
  return typeof v.nome === "string" && typeof v.tipo === "string" && Array.isArray(v.publicacoes);
}

export const lerPortal = cache(async (slug: string): Promise<LeituraPortal> => {
  if (!slugValido(slug)) return { tipo: "inexistente" };
  try {
    const resposta = await fetch(`${urlApiInterna()}/api/v1/publico/${encodeURIComponent(slug)}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
    if (resposta.status === 404 || resposta.status === 422) return { tipo: "inexistente" };
    if (!resposta.ok) return { tipo: "falha" };
    const corpo: unknown = await resposta.json();
    return pareceDePortal(corpo) ? { tipo: "ok", portal: corpo, consultadoEm: Date.now() } : { tipo: "falha" };
  } catch {
    return { tipo: "falha" };
  }
});

const NAO_INDEXAR: Metadata["robots"] = { index: false, follow: false };
const INDEXAR: Metadata["robots"] = { index: true, follow: true };

/** Metadados da página inicial do portal (`/portal/{slug}`). */
export function metadadosPortal(slug: string, leitura: LeituraPortal): Metadata {
  if (leitura.tipo === "inexistente") return { title: "Portal não encontrado", robots: NAO_INDEXAR };
  const caminho = `/portal/${encodeURIComponent(slug)}`;
  if (leitura.tipo === "falha") {
    // indisponibilidade momentânea: sem noindex (que tiraria o portal do buscador)
    return { title: "Portal público", alternates: { canonical: caminho }, robots: INDEXAR };
  }
  const { portal } = leitura;
  const quantidade = portal.publicacoes.length;
  const titulo = `${portal.nome} — Portal público`;
  const descricao =
    quantidade === 0
      ? `Portal público de ${portal.nome} (${rotuloTipo(portal.tipo)}) no ${SITE}. Ainda não há resumos publicados.`
      : `${quantidade} ${quantidade === 1 ? "resumo publicado" : "resumos publicados"} por ${portal.nome} (${rotuloTipo(portal.tipo)}), aprovados por pessoa diferente de quem os preparou. Documentos privados não são publicados.`;
  return {
    title: titulo,
    description: descricao,
    alternates: { canonical: caminho },
    robots: INDEXAR,
    openGraph: { type: "website", siteName: SITE, locale: "pt_BR", title: titulo, description: descricao, url: caminho },
  };
}

/** Metadados de uma publicação (`/portal/{slug}/{id}`); publicação ausente/retirada → não indexar. */
export function metadadosPublicacao(slug: string, id: string, leitura: LeituraPortal): Metadata {
  if (leitura.tipo === "inexistente") return { title: "Portal não encontrado", robots: NAO_INDEXAR };
  const caminho = `/portal/${encodeURIComponent(slug)}/${encodeURIComponent(id)}`;
  if (leitura.tipo === "falha") {
    return { title: "Resumo publicado", alternates: { canonical: caminho }, robots: INDEXAR };
  }
  const { portal } = leitura;
  const publicacao = portal.publicacoes.find((p) => p.id === id);
  if (!publicacao) return { title: "Publicação não encontrada", robots: NAO_INDEXAR };
  const titulo = `${publicacao.titulo} — ${portal.nome}`;
  const descricao = `Resumo publicado por ${portal.nome} em ${formatarInstante(publicacao.publicada_em)} (horário de Brasília), revisado e aprovado por pessoa diferente de quem o preparou.`;
  return {
    title: titulo,
    description: descricao,
    alternates: { canonical: caminho },
    robots: INDEXAR,
    openGraph: {
      type: "article",
      siteName: SITE,
      locale: "pt_BR",
      title: titulo,
      description: descricao,
      url: caminho,
      publishedTime: publicacao.publicada_em,
    },
  };
}

/** Portais com publicações no ar (GET /api/v1/publico/portais); falha → lista vazia. */
export async function listarPortais(): Promise<PortalResumo[]> {
  try {
    const resposta = await fetch(`${urlApiInterna()}/api/v1/publico/portais`, {
      headers: { Accept: "application/json" },
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5_000),
    });
    if (!resposta.ok) return [];
    const corpo: unknown = await resposta.json();
    if (!Array.isArray(corpo)) return [];
    return corpo.filter(
      (p): p is PortalResumo =>
        typeof p === "object" &&
        p !== null &&
        typeof (p as PortalResumo).slug === "string" &&
        slugValido((p as PortalResumo).slug) &&
        typeof (p as PortalResumo).atualizado_em === "string",
    );
  } catch {
    return [];
  }
}
