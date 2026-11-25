import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Contêiner analítico padronizado para gráficos, matrizes e blocos de inteligência.
 * Reúne cabeçalho claro, área de visualização e rodapé de proveniência/ressalva.
 */
export function CartaoAnalitico({
  titulo,
  descricao,
  acoes,
  rodape,
  className,
  classeCorpo,
  children,
}: {
  titulo: ReactNode;
  descricao?: ReactNode;
  acoes?: ReactNode;
  rodape?: ReactNode;
  className?: string;
  classeCorpo?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border bg-surface shadow-[var(--shadow-card)]",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b bg-surface-subtle/70 px-5 py-4">
        <div className="min-w-0 space-y-0.5">
          <h3 className="font-display text-sm font-semibold leading-5 text-foreground">
            {titulo}
          </h3>
          {descricao ? (
            <p className="text-xs leading-5 text-muted-foreground text-pretty">{descricao}</p>
          ) : null}
        </div>
        {acoes ? <div className="flex shrink-0 items-center gap-2">{acoes}</div> : null}
      </div>
      <div className={cn("p-5", classeCorpo)}>{children}</div>
      {rodape ? (
        <div className="border-t bg-surface-subtle/50 px-5 py-3 text-xs text-muted-foreground">
          {rodape}
        </div>
      ) : null}
    </div>
  );
}
