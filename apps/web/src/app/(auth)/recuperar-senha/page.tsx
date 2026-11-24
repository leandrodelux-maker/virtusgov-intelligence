import type { Metadata } from "next";

import { CabecalhoAuth } from "@/components/auth/cabecalho";
import { FormularioRecuperar } from "@/components/auth/formulario-recuperar";

export const metadata: Metadata = { title: "Recuperar acesso" };

export default function PaginaRecuperarSenha() {
  return (
    <>
      <CabecalhoAuth
        secao="Acesso"
        titulo="Recuperar acesso"
        descricao="Informe o e-mail da sua conta. Se ele estiver cadastrado, enviaremos um link para definir uma nova senha."
      />
      <FormularioRecuperar />
    </>
  );
}
