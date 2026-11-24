import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { AdministracaoSaas } from "@/components/plataforma/administracao-saas";

export const metadata: Metadata = { title: "Administração SaaS" };

export default function PaginaAdministracao() {
  return (
    // a aba vem da URL (useSearchParams): leitura só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando a administração…" />}>
      <AdministracaoSaas />
    </Suspense>
  );
}
