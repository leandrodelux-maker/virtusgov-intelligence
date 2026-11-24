"use client";

import type { LucideIcon } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Abas no padrão WAI-ARIA (tablist/tab/tabpanel) com ativação automática: setas ←/→ e
 * Home/End movem o foco e selecionam; só a aba selecionada fica na ordem do Tab (tabindex
 * móvel). Os painéis permanecem montados (atributo `hidden`), preservando formulários em edição.
 */
export interface Aba<T extends string> {
  id: T;
  rotulo: string;
  icone?: LucideIcon;
  /** Indicador curto ao lado do rótulo (ex.: contagem). Entra no nome acessível. */
  selo?: ReactNode;
}

export function idAba(base: string, id: string) {
  return `${base}-aba-${id}`;
}

export function idPainelAba(base: string, id: string) {
  return `${base}-painel-${id}`;
}

export function ListaAbas<T extends string>({
  idBase,
  rotulo,
  abas,
  ativa,
  aoSelecionar,
  className,
}: {
  idBase: string;
  rotulo: string;
  abas: readonly Aba<T>[];
  ativa: T;
  aoSelecionar: (id: T) => void;
  className?: string;
}) {
  function aoTeclar(evento: KeyboardEvent<HTMLDivElement>) {
    const atual = abas.findIndex((aba) => aba.id === ativa);
    let proxima: number | null = null;
    if (evento.key === "ArrowRight") proxima = (atual + 1) % abas.length;
    else if (evento.key === "ArrowLeft") proxima = (atual - 1 + abas.length) % abas.length;
    else if (evento.key === "Home") proxima = 0;
    else if (evento.key === "End") proxima = abas.length - 1;
    if (proxima === null) return;
    evento.preventDefault();
    const destino = abas[proxima];
    if (!destino) return;
    aoSelecionar(destino.id);
    document.getElementById(idAba(idBase, destino.id))?.focus();
  }

  return (
    // em telas estreitas as abas quebram linha: todas ficam visíveis (sem rolagem oculta)
    <div className={cn("border-b", className)}>
      <div
        role="tablist"
        aria-label={rotulo}
        onKeyDown={aoTeclar}
        className="flex flex-wrap gap-x-1"
      >
        {abas.map((aba) => {
          const selecionada = aba.id === ativa;
          const Icone = aba.icone;
          return (
            <button
              key={aba.id}
              id={idAba(idBase, aba.id)}
              type="button"
              role="tab"
              aria-selected={selecionada}
              aria-controls={idPainelAba(idBase, aba.id)}
              tabIndex={selecionada ? 0 : -1}
              onClick={() => aoSelecionar(aba.id)}
              className={cn(
                "relative inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-t-md px-3 text-sm font-medium",
                "outline-offset-[-2px] [&_svg]:size-4 [&_svg]:shrink-0",
                selecionada
                  ? "text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary"
                  : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
              )}
            >
              {Icone ? (
                <Icone aria-hidden="true" className={selecionada ? "text-primary" : undefined} />
              ) : null}
              {aba.rotulo}
              {aba.selo}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function PainelAba({
  idBase,
  id,
  ativa,
  children,
  className,
}: {
  idBase: string;
  id: string;
  ativa: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="tabpanel"
      id={idPainelAba(idBase, id)}
      aria-labelledby={idAba(idBase, id)}
      hidden={!ativa}
      tabIndex={0}
      className={cn("pt-6 focus:outline-none focus-visible:outline-2", className)}
    >
      {children}
    </div>
  );
}
