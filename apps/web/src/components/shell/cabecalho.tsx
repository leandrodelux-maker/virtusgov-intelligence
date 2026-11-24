"use client";

import { Menu, Search } from "lucide-react";

import type { SessaoOut } from "@/lib/api";

import { AlternarTema } from "./alternar-tema";
import { ID_GAVETA } from "./gaveta-navegacao";
import { MenuUsuario } from "./menu-usuario";
import { ATALHO_PALETA } from "./paleta-comandos";
import { SeletorExercicio } from "./seletor-exercicio";
import { SeletorOrganizacao } from "./seletor-organizacao";
import { Trilha } from "./trilha";

/** Cabeçalho do shell: trilha, busca global, exercício, organização, tema e usuário. */
export function Cabecalho({
  sessao,
  ano,
  gavetaAberta,
  aoAbrirGaveta,
  aoAbrirPaleta,
}: {
  sessao: SessaoOut;
  ano: number | null;
  gavetaAberta: boolean;
  aoAbrirGaveta: () => void;
  aoAbrirPaleta: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 border-b bg-surface">
      <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-4 lg:px-6">
        <button
          type="button"
          onClick={aoAbrirGaveta}
          aria-expanded={gavetaAberta}
          aria-controls={ID_GAVETA}
          className="-ml-1 inline-flex size-9 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-surface-muted lg:hidden"
        >
          <Menu className="size-5" aria-hidden="true" />
          <span className="sr-only">Abrir menu de navegação</span>
        </button>

        <Trilha ano={ano} className="flex-1" />

        <button
          type="button"
          onClick={aoAbrirPaleta}
          aria-keyshortcuts={ATALHO_PALETA}
          aria-haspopup="dialog"
          className="inline-flex size-9 shrink-0 items-center justify-center gap-2 rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground md:h-9 md:w-40 md:justify-start lg:w-56 md:border md:border-input md:px-3 md:text-sm"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only md:not-sr-only md:flex-1 md:text-left">Buscar…</span>
          <kbd className="hidden rounded-sm border px-1.5 text-[0.6875rem] leading-5 md:inline">
            Ctrl K
          </kbd>
        </button>

        <SeletorExercicio className="hidden md:block" />
        <div className="hidden min-w-0 lg:block">
          <SeletorOrganizacao sessao={sessao} />
        </div>
        <AlternarTema />
        <MenuUsuario sessao={sessao} />
      </div>
    </header>
  );
}
