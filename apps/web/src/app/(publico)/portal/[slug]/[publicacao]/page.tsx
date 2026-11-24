import type { Metadata } from "next";

import { PortalOrganizacao } from "@/components/portal/portal-organizacao";
import { lerPortal, metadadosPublicacao } from "@/lib/portal-servidor";

/** Resumo publicado no portal (P36): metadados do resumo e conteúdo já no HTML. */
export async function generateMetadata(props: PageProps<"/portal/[slug]/[publicacao]">): Promise<Metadata> {
  const { slug, publicacao } = await props.params;
  return metadadosPublicacao(slug, publicacao, await lerPortal(slug));
}

export default async function PaginaPublicacaoPortal(props: PageProps<"/portal/[slug]/[publicacao]">) {
  const { slug, publicacao } = await props.params;
  const leitura = await lerPortal(slug);
  return (
    <PortalOrganizacao
      slug={slug}
      publicacaoId={publicacao}
      inicial={leitura.tipo === "ok" ? { portal: leitura.portal, consultadoEm: leitura.consultadoEm } : undefined}
    />
  );
}
