import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { PesquisaPrecos } from "@/components/compras/pesquisa-precos";

export const metadata: Metadata = { title: "Pesquisa de preços" };

export default function PaginaCompras() {
  return (
    // filtros vêm da URL (useSearchParams): a leitura acontece só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando a pesquisa de preços…" />}>
      <PesquisaPrecos />
    </Suspense>
  );
}
