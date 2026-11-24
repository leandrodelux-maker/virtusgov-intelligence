import type { Metadata } from "next";

import { ListaImportacoes } from "@/components/importacoes/lista-importacoes";

export const metadata: Metadata = { title: "Importações oficiais" };

export default function PaginaImportacoes() {
  return <ListaImportacoes />;
}
