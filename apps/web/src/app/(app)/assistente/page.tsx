import type { Metadata } from "next";
import { Suspense } from "react";

import { EstadoCarregando } from "@/components/auth/estados";
import { AssistenteIA } from "@/components/ia/assistente-ia";

export const metadata: Metadata = { title: "Assistente IA" };

export default function PaginaAssistenteIA() {
  return (
    // a aba e o dossiê pré-selecionado vêm da URL (useSearchParams): leitura só no cliente
    <Suspense fallback={<EstadoCarregando mensagem="Carregando o assistente…" />}>
      <AssistenteIA />
    </Suspense>
  );
}
