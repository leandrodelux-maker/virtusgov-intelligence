import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { DetalheDossie } from "@/components/dossies/detalhe-dossie";

export const metadata: Metadata = { title: "Dossiê" };

export default async function PaginaDossie(props: PageProps<"/dossies/[id]">) {
  const { id } = await props.params;
  return (
    // a aba ativa fica na URL (?aba=): leitura só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando o dossiê…" />}>
      <DetalheDossie id={id} />
    </Suspense>
  );
}
