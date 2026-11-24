import type { Metadata } from "next";

import { PortalOrganizacao } from "@/components/portal/portal-organizacao";

export const metadata: Metadata = { title: "Portal público" };

export default async function PaginaPortal(props: PageProps<"/portal/[slug]">) {
  const { slug } = await props.params;
  return <PortalOrganizacao slug={slug} />;
}
