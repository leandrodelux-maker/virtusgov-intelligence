import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { ConsultaPlanos } from "@/components/transferencias/consulta-planos";

export const metadata: Metadata = { title: "Transferências especiais" };

export default function PaginaTransferenciasEspeciais() {
  return (
    // filtros vêm da URL (useSearchParams): a leitura acontece só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando planos de ação…" />}>
      <ConsultaPlanos />
    </Suspense>
  );
}
