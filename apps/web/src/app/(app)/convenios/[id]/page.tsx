import type { Metadata } from "next";

import { DetalheConvenio } from "@/components/convenios/detalhe-convenio";

export const metadata: Metadata = { title: "Detalhe do convênio" };

export default async function PaginaDetalheConvenio(props: PageProps<"/convenios/[id]">) {
  const { id } = await props.params;
  return <DetalheConvenio id={id} />;
}
