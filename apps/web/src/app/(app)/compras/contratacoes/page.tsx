import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { ListaContratacoes } from "@/components/compras/lista-contratacoes";

export const metadata: Metadata = { title: "Contratações (PNCP)" };

export default function PaginaContratacoes() {
  return (
    <Suspense fallback={<EstadoCarregando mensagem="Carregando contratações…" />}>
      <ListaContratacoes />
    </Suspense>
  );
}
