import type { Metadata } from "next";

import { PortalOrganizacao } from "@/components/portal/portal-organizacao";

export const metadata: Metadata = { title: "Resumo publicado" };

export default async function PaginaPublicacaoPortal(props: PageProps<"/portal/[slug]/[publicacao]">) {
  const { slug, publicacao } = await props.params;
  return <PortalOrganizacao slug={slug} publicacaoId={publicacao} />;
}
