import type { Metadata } from "next";

import { FormularioDescadastro } from "@/components/alertas/formulario-descadastro";
import { CabecalhoAuth } from "@/components/auth/cabecalho";

export const metadata: Metadata = {
  title: "Descadastrar alertas",
  // página de uso pontual a partir do e-mail: fora dos buscadores
  robots: { index: false, follow: false },
};

/** Página pública (sem login), no layout das páginas de autenticação. */
export default function PaginaDescadastrarAlertas() {
  return (
    <>
      <CabecalhoAuth
        secao="Alertas"
        titulo="Descadastrar alertas"
        descricao="Cancele o recebimento dos alertas da assinatura que enviou o e-mail."
      />
      <FormularioDescadastro />
    </>
  );
}
