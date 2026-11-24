import type { Metadata } from "next";
import { Suspense } from "react";

import { CentralAlertas } from "@/components/alertas/central-alertas";
import { EstadoCarregando } from "@/components/auth/estados";

export const metadata: Metadata = { title: "Alertas" };

export default function PaginaAlertas() {
  return (
    // aba e filtros vêm da URL (useSearchParams): a leitura acontece só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando alertas…" />}>
      <CentralAlertas />
    </Suspense>
  );
}
