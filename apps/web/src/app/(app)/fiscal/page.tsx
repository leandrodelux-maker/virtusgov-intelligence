import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { InteligenciaFiscal } from "@/components/fiscal/inteligencia-fiscal";

export const metadata: Metadata = { title: "Inteligência fiscal" };

export default function PaginaFiscal() {
  return (
    // filtros vêm da URL (useSearchParams): a leitura acontece só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando a inteligência fiscal…" />}>
      <InteligenciaFiscal />
    </Suspense>
  );
}
