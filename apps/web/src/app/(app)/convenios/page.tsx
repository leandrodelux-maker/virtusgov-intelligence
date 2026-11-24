import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { ListaConvenios } from "@/components/convenios/lista-convenios";

export const metadata: Metadata = { title: "Convênios" };

export default function PaginaConvenios() {
  return (
    // filtros vêm da URL (useSearchParams): a leitura acontece só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando convênios…" />}>
      <ListaConvenios />
    </Suspense>
  );
}
