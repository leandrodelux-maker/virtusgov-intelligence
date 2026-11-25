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
    <div className={cn("xl:border-b", className)}>
      <div
        role="tablist"
        aria-label={rotulo}
        onKeyDown={aoTeclar}
        className="flex flex-wrap gap-1.5 xl:gap-x-1 xl:gap-y-0"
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
                "relative inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg border px-3.5 text-sm font-medium transition-colors",
                "xl:h-11 xl:rounded-b-none xl:rounded-t-lg xl:border-0",
                "outline-offset-[-2px] [&_svg]:size-4 [&_svg]:shrink-0",
                selecionada
                  ? "border-primary bg-primary/10 text-foreground xl:bg-transparent xl:font-semibold xl:after:absolute xl:after:inset-x-2 xl:after:bottom-0 xl:after:h-[2.5px] xl:after:rounded-full xl:after:bg-primary"
                  : "border-border bg-surface text-muted-foreground hover:bg-surface-muted hover:text-foreground xl:bg-transparent",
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
      className={cn("pt-6", className)}
    >
      {children}
    </div>
  );
}
