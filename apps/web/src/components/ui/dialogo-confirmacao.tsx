"use client";

import type { FormEvent, ReactNode } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import type { ProblemaApi } from "@/lib/api";

import { Button } from "./button";
import { Dialogo, RodapeDialogo } from "./dialogo";

/**
 * Confirmação de ações de impacto (publicar, suspender, mudar plano, lançar fatura, encerrar):
 * formulário dentro de um <dialog> modal, com o motivo/campos exigidos e o erro da API.
 * Em ações de perigo sem campos, o foco inicial vai para "Cancelar" (Enter não confirma por
 * engano); campos marcados com `data-foco-inicial` recebem o foco quando existirem.
 */
export function DialogoConfirmacao({
  aberto,
  aoFechar,
  titulo,
  descricao,
  rotuloConfirmar,
  rotuloCarregando,
  perigo = false,
  carregando = false,
  problema,
  aoConfirmar,
  children,
  focoNoCancelar,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: ReactNode;
  descricao?: ReactNode;
  rotuloConfirmar: string;
  rotuloCarregando?: string;
  perigo?: boolean;
  carregando?: boolean;
  problema?: ProblemaApi | null;
  /** Chamado no envio do formulário; valide os campos aqui e só então dispare a mutação. */
  aoConfirmar: () => void;
  children?: ReactNode;
  /** Padrão: em ações de perigo. */
  focoNoCancelar?: boolean;
}) {
  const cancelarComFoco = focoNoCancelar ?? perigo;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!carregando) aoConfirmar();
  }

  return (
    <Dialogo aberto={aberto} aoFechar={aoFechar} titulo={titulo} descricao={descricao}>
      <form noValidate onSubmit={enviar} className="space-y-4 p-5">
        {children}
        <AlertaProblema problema={problema} />
        <RodapeDialogo>
          <Button variant="secondary" onClick={aoFechar} {...(cancelarComFoco ? { "data-foco-inicial": true } : {})}>
            Cancelar
          </Button>
          <Button type="submit" variant={perigo ? "perigo" : "primary"} carregando={carregando}>
            {carregando ? (rotuloCarregando ?? "Enviando…") : rotuloConfirmar}
          </Button>
        </RodapeDialogo>
      </form>
    </Dialogo>
  );
}
