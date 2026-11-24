import type { Metadata } from "next";

import { CabecalhoAuth } from "@/components/auth/cabecalho";
import { FormularioSolicitacao } from "@/components/onboarding/formulario-solicitacao";

export const metadata: Metadata = { title: "Solicitar acesso" };

/** Página pública (sem login), no layout das páginas de autenticação. */
export default function PaginaSolicitarAcesso() {
  return (
    <>
      <CabecalhoAuth
        secao="Acesso institucional"
        titulo="Solicitar acesso ao VirtusGov"
        descricao="Para prefeituras, fundos, secretarias, câmaras e consórcios. A equipe da plataforma analisa cada pedido; nenhum acesso é liberado automaticamente."
      />
      <FormularioSolicitacao />
    </>
  );
}
