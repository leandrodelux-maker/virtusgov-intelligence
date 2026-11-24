import type { Metadata } from "next";

import { CabecalhoAuth } from "@/components/auth/cabecalho";
import { SelecaoOrganizacao } from "@/components/auth/selecao-organizacao";

export const metadata: Metadata = { title: "Selecionar organização" };

export default function PaginaSelecionarOrganizacao() {
  return (
    <>
      <CabecalhoAuth
        secao="Acesso"
        titulo="Selecione a organização"
        descricao="Escolha a organização em que deseja trabalhar. Você poderá trocá-la depois."
      />
      <SelecaoOrganizacao />
    </>
  );
}
