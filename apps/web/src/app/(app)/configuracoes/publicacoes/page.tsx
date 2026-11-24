import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { CentralPublicacoes } from "@/components/publicacoes/central-publicacoes";

export const metadata: Metadata = { title: "Publicações do portal" };

export default function PaginaPublicacoes() {
  return (
    // a publicação selecionada vem da URL (?publicacao=): leitura só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando as publicações…" />}>
      <CentralPublicacoes />
    </Suspense>
  );
}
