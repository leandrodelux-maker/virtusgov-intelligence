import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { RadarEmendas } from "@/components/emendas/radar-emendas";

export const metadata: Metadata = { title: "Radar de emendas" };

export default function PaginaRadarEmendas() {
  return (
    // filtros vêm da URL (useSearchParams): a leitura acontece só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando o radar…" />}>
      <RadarEmendas />
    </Suspense>
  );
}
