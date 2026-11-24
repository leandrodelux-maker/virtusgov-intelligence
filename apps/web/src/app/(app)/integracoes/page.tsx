import type { Metadata } from "next";

import { CentralIntegracoes } from "@/components/integracoes/central-integracoes";

export const metadata: Metadata = { title: "Central de integrações" };

export default function PaginaCentralIntegracoes() {
  return <CentralIntegracoes />;
}
