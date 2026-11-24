import type { Metadata } from "next";

import { DetalheMunicipio } from "@/components/municipios/detalhe-municipio";

export const metadata: Metadata = { title: "Município" };

export default async function PaginaDetalheMunicipio(props: PageProps<"/municipios/[codigo]">) {
  const { codigo } = await props.params;
  return <DetalheMunicipio codigo={codigo} />;
}
