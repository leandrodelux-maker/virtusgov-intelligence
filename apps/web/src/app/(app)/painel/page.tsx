import type { Metadata } from "next";

import { VisaoGeral } from "@/components/painel/visao-geral";

export const metadata: Metadata = { title: "Visão geral" };

export default function PaginaVisaoGeral() {
  return <VisaoGeral />;
}
