import type { Metadata } from "next";

import { CabecalhoAuth } from "@/components/auth/cabecalho";
import { FormularioVerificacao } from "@/components/auth/formulario-verificacao";

export const metadata: Metadata = { title: "Verificação em duas etapas" };

export default function PaginaVerificacao() {
  return (
    <>
      <CabecalhoAuth
        secao="Verificação em duas etapas"
        titulo="Confirme a sua identidade"
        descricao="Digite o código gerado pelo aplicativo autenticador vinculado à sua conta."
      />
      <FormularioVerificacao />
    </>
  );
}
