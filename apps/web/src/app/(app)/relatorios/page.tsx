import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { RelatorioAlertasPeriodo } from "@/components/relatorios/relatorio-alertas";

export const metadata: Metadata = { title: "Relatórios" };

export default function PaginaRelatorios() {
  return (
    // o período vem da URL (useSearchParams): a leitura acontece só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando relatórios…" />}>
      <RelatorioAlertasPeriodo />
    </Suspense>
  );
}
