import type { Metadata } from "next";

import { CabecalhoAuth } from "@/components/auth/cabecalho";
import { FormularioEntrar } from "@/components/auth/formulario-entrar";

export const metadata: Metadata = { title: "Entrar" };

export default function PaginaEntrar() {
  return (
    <>
      <CabecalhoAuth
        secao="Acesso"
        titulo="Entrar no VirtusGov"
        descricao="Informe o e-mail e a senha da sua conta."
      />
      <FormularioEntrar />
    </>
  );
}
