"use client";

import { X } from "lucide-react";

import { Marca } from "@/components/marca";
import { Dialogo } from "@/components/ui/dialogo";
import type { SessaoOut } from "@/lib/api";

import { NavegacaoPrincipal } from "./navegacao-principal";
import { SeletorExercicio } from "./seletor-exercicio";
import { SeletorOrganizacao } from "./seletor-organizacao";

export const ID_GAVETA = "gaveta-navegacao";

/** Navegação no celular/tablet (< lg): gaveta modal com foco preso e Esc para fechar. */
export function GavetaNavegacao({
  aberta,
  aoFechar,
  sessao,
  ano,
}: {
  aberta: boolean;
  aoFechar: () => void;
  sessao: SessaoOut;
  ano: number | null;
}) {
  return (
    <Dialogo
      aberto={aberta}
      aoFechar={aoFechar}
      titulo="Menu de navegação"
      posicao="esquerda"
      semCabecalho
      className="bg-sidebar text-sidebar-foreground"
    >
      <div id={ID_GAVETA} className="flex h-full flex-col">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-sidebar-foreground/10 pl-4 pr-2">
          <Marca variante="sidebar" />
          <button
            type="button"
            onClick={aoFechar}
            className="inline-flex size-9 items-center justify-center rounded-md text-sidebar-foreground/85 hover:bg-sidebar-foreground/8 focus-visible:outline-accent"
          >
            <X className="size-4" aria-hidden="true" />
            <span className="sr-only">Fechar menu</span>
          </button>
        </div>
        <div className="space-y-3 border-b border-sidebar-foreground/10 px-4 py-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium">Organização</p>
            <SeletorOrganizacao sessao={sessao} variante="gaveta" />
          </div>
          <SeletorExercicio rotuloVisivel variante="gaveta" className="md:hidden" />
        </div>
        <NavegacaoPrincipal
          adminPlataforma={sessao.usuario.admin_plataforma}
          ano={ano}
          aoNavegar={aoFechar}
        />
      </div>
    </Dialogo>
  );
}
