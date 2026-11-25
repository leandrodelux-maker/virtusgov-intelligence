import type { Metadata } from "next";

import { VitrineDesignSystem } from "@/components/design-system/vitrine-design-system";

export const metadata: Metadata = {
  title: "Design System",
};

export default function PaginaDesignSystem() {
  const ambienteDesenvolvimento = process.env.NODE_ENV === "development";
  return <VitrineDesignSystem ambienteDesenvolvimento={ambienteDesenvolvimento} />;
}
