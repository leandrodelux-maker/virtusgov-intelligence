import type { Metadata } from "next";

import { DetalhePlano } from "@/components/transferencias/detalhe-plano";

export const metadata: Metadata = { title: "Plano de ação" };

export default async function PaginaPlanoAcao(props: PageProps<"/transferencias-especiais/[id]">) {
  const { id } = await props.params;
  return <DetalhePlano id={id} />;
}
