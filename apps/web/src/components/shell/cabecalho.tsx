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

/** Cabeçalho executivo do shell: trilha, busca global (Ctrl+K), contexto operacional, tema e usuário. */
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
    <header className="sticky top-0 z-30 border-b border-border/85 bg-surface/90 backdrop-blur-md">
      <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-5 lg:px-7">
        <button
          type="button"
          onClick={aoAbrirGaveta}
          aria-expanded={gavetaAberta}
          aria-controls={ID_GAVETA}
          className="-ml-1 inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-surface-muted lg:hidden"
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
          className="inline-flex size-9 shrink-0 items-center justify-center gap-2 rounded-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground md:h-9 md:w-44 md:justify-start md:border md:border-border md:bg-surface-subtle md:px-3 md:text-sm md:hover:border-border-strong lg:w-60"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="sr-only md:not-sr-only md:flex-1 md:text-left">Buscar…</span>
          <kbd className="hidden rounded border border-border bg-surface px-1.5 font-mono text-[0.6875rem] leading-5 text-muted-foreground md:inline">
            Ctrl K
          </kbd>
        </button>

        <SeletorExercicio className="hidden md:block" />

        <div className="hidden min-w-0 lg:block">
          <SeletorOrganizacao sessao={sessao} />
        </div>

        <span aria-hidden="true" className="hidden h-5 w-px bg-border sm:block" />

        <AlternarTema />
        <MenuUsuario sessao={sessao} />
      </div>
    </header>
  );
}
