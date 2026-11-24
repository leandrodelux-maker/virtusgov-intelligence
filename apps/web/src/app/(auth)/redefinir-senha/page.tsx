import type { Metadata } from "next";

import { CabecalhoAuth } from "@/components/auth/cabecalho";
import { FormularioRedefinir } from "@/components/auth/formulario-redefinir";

export const metadata: Metadata = { title: "Definir nova senha" };

export default function PaginaRedefinirSenha() {
  return (
    <>
      <CabecalhoAuth
        secao="Acesso"
        titulo="Definir nova senha"
        descricao="Escolha uma nova senha para a sua conta. As sessões abertas com a senha anterior deixam de valer."
      />
      <FormularioRedefinir />
    </>
  );
}
