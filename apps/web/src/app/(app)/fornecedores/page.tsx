import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { ConsultaSancoes } from "@/components/fornecedores/consulta-sancoes";

export const metadata: Metadata = { title: "Fornecedores e sanções" };

export default function PaginaFornecedores() {
  return (
    // o CNPJ vem da URL (useSearchParams): a leitura acontece só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando…" />}>
      <ConsultaSancoes />
    </Suspense>
  );
}
