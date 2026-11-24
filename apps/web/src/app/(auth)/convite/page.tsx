import type { Metadata } from "next";

import { FluxoConvite } from "@/components/auth/fluxo-convite";

export const metadata: Metadata = { title: "Convite" };

export default function PaginaConvite() {
  return <FluxoConvite />;
}
