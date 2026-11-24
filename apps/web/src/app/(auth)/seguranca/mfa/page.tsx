import type { Metadata } from "next";

import { ConfiguracaoMfa } from "@/components/auth/configuracao-mfa";

export const metadata: Metadata = { title: "Verificação em duas etapas" };

export default function PaginaConfigurarMfa() {
  return <ConfiguracaoMfa />;
}
