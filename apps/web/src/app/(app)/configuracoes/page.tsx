import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { ConfiguracoesOrganizacao } from "@/components/configuracoes/configuracoes-organizacao";

export const metadata: Metadata = { title: "Configurações" };

export default function PaginaConfiguracoes() {
  return (
    // a aba vem da URL (useSearchParams): leitura só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando as configurações…" />}>
      <ConfiguracoesOrganizacao />
    </Suspense>
  );
}
