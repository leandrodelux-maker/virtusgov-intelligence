import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { ListaDossies } from "@/components/dossies/lista-dossies";

export const metadata: Metadata = { title: "Dossiês" };

export default function PaginaDossies() {
  return (
    // o diálogo de criação lê o exercício da URL (useSearchParams): leitura só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando dossiês…" />}>
      <ListaDossies />
    </Suspense>
  );
}
