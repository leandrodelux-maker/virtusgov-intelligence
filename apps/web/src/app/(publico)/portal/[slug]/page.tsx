import type { Metadata } from "next";

import { PortalOrganizacao } from "@/components/portal/portal-organizacao";
import { lerPortal, metadadosPortal } from "@/lib/portal-servidor";

/** Portal público indexável (P36): metadados úteis e conteúdo já no HTML quando a API responde. */
export async function generateMetadata(props: PageProps<"/portal/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  return metadadosPortal(slug, await lerPortal(slug));
}

export default async function PaginaPortal(props: PageProps<"/portal/[slug]">) {
  const { slug } = await props.params;
  const leitura = await lerPortal(slug);
  return (
    <PortalOrganizacao
      slug={slug}
      inicial={leitura.tipo === "ok" ? { portal: leitura.portal, consultadoEm: leitura.consultadoEm } : undefined}
    />
  );
}
