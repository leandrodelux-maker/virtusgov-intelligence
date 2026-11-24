import type { Metadata } from "next";

import { DetalheLote } from "@/components/importacoes/detalhe-lote";

export const metadata: Metadata = { title: "Lote de importação" };

export default async function PaginaLoteImportacao(props: PageProps<"/integracoes/importacoes/[id]">) {
  const { id } = await props.params;
  return <DetalheLote id={id} />;
}
