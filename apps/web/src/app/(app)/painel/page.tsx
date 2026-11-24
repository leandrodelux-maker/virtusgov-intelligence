import type { Metadata } from "next";

import { PainelInicial } from "@/components/painel/painel-inicial";

export const metadata: Metadata = { title: "Painel" };

export default function PaginaPainel() {
  return <PainelInicial />;
}
