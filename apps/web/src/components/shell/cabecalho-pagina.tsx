import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Cabeçalho de página: seção, título (h1), descrição e ações. */
export function CabecalhoPagina({
  secao,
  titulo,
  descricao,
  acoes,
  className,
}: {
  secao?: string;
  titulo: ReactNode;
  descricao?: ReactNode;
  acoes?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "mb-7 flex flex-col gap-4 border-b border-border/75 pb-5 lg:mb-8 lg:flex-row lg:items-end lg:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-1.5">
        {secao ? (
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-primary">
            {secao}
          </p>
        ) : null}
        <h1 className="font-display text-2xl font-bold leading-tight tracking-[-0.025em] text-balance break-words sm:text-[1.6875rem]">
          {titulo}
        </h1>
        {descricao ? (
          <div className="max-w-3xl text-sm leading-6 text-muted-foreground text-pretty">
            {descricao}
          </div>
        ) : null}
      </div>
      {acoes ? <div className="flex shrink-0 flex-wrap items-center gap-2.5">{acoes}</div> : null}
    </header>
  );
}

/** Seção de conteúdo com título (h2) e nota de fonte opcional. */
export function Secao({
  titulo,
  descricao,
  acoes,
  children,
  className,
  id,
}: {
  titulo: ReactNode;
  descricao?: ReactNode;
  acoes?: ReactNode;
  children: ReactNode;
  className?: string;
  id: string;
}) {
  return (
    <section aria-labelledby={id} className={cn("space-y-3.5", className)}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <h2 id={id} className="font-display text-[1.0625rem] font-semibold leading-6 tracking-[-0.015em]">
            {titulo}
          </h2>
          {descricao ? (
            <div className="text-sm leading-6 text-muted-foreground text-pretty">{descricao}</div>
          ) : null}
        </div>
        {acoes ? <div className="flex shrink-0 flex-wrap gap-2">{acoes}</div> : null}
      </div>
      {children}
    </section>
  );
}
