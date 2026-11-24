import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { ListaMunicipios } from "@/components/municipios/lista-municipios";

export const metadata: Metadata = { title: "Municípios" };

export default function PaginaMunicipios() {
  return (
    <Suspense fallback={<EstadoCarregando mensagem="Carregando municípios…" />}>
      <ListaMunicipios />
    </Suspense>
  );
}
