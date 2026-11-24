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
        "mb-6 flex flex-col gap-4 lg:mb-8 lg:flex-row lg:items-end lg:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-1.5">
        {secao ? (
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">{secao}</p>
        ) : null}
        <h1 className="text-2xl font-semibold leading-tight tracking-tight text-balance break-words">
          {titulo}
        </h1>
        {descricao ? (
          <div className="max-w-3xl text-sm leading-6 text-muted-foreground text-pretty">
            {descricao}
          </div>
        ) : null}
      </div>
      {acoes ? <div className="flex shrink-0 flex-wrap items-center gap-2">{acoes}</div> : null}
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
    <section aria-labelledby={id} className={cn("space-y-3", className)}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h2 id={id} className="text-base font-semibold leading-6">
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
