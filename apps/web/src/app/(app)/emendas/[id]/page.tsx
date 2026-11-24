import type { Metadata } from "next";

import { DetalheEmenda } from "@/components/emendas/detalhe-emenda";

export const metadata: Metadata = { title: "Detalhe da emenda" };

export default async function PaginaDetalheEmenda(props: PageProps<"/emendas/[id]">) {
  const { id } = await props.params;
  return <DetalheEmenda id={id} />;
}
