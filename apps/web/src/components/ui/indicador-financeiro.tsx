import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type TomIndicador = "neutro" | "primario" | "sucesso" | "aviso" | "erro";

const BORDA_TOM: Record<TomIndicador, string> = {
  neutro: "before:bg-border-strong/80",
  primario: "before:bg-primary",
  sucesso: "before:bg-success",
  aviso: "before:bg-warning",
  erro: "before:bg-danger",
};

const ICONE_TOM: Record<TomIndicador, string> = {
  neutro: "bg-surface-muted text-muted-foreground",
  primario: "bg-primary/10 text-primary",
  sucesso: "bg-success/10 text-success",
  aviso: "bg-warning/10 text-warning",
  erro: "bg-danger/10 text-danger",
};

/**
 * Cartão executivo de indicador financeiro ou operacional.
 * Usa tipografia display tabular, diferencia explicitamente ausência de dado
 * (quando `ausente` é verdadeiro) de valor zero e expõe fonte/detalhe abaixo.
 */
export function IndicadorFinanceiro({
  rotulo,
  valor,
  detalhe,
  icone: Icone,
  tom = "neutro",
  ausente = false,
  selo,
  className,
}: {
  rotulo: string;
  valor: ReactNode;
  detalhe?: ReactNode;
  icone?: LucideIcon;
  tom?: TomIndicador;
  /** Quando verdadeiro, estiliza o valor como dado ausente ("Não informado") em vez de cifra. */
  ausente?: boolean;
  selo?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex flex-col justify-between gap-3 overflow-hidden rounded-xl border bg-surface p-4 pt-4.5 shadow-[var(--shadow-card)] transition-colors before:absolute before:inset-x-0 before:top-0 before:h-[2.5px]",
        BORDA_TOM[tom],
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-semibold tracking-[0.02em] text-muted-foreground">
          {rotulo}
        </span>
        {Icone ? (
          <span
            aria-hidden="true"
            className={cn(
              "inline-flex size-7 shrink-0 items-center justify-center rounded-lg",
              ICONE_TOM[tom],
            )}
          >
            <Icone className="size-3.5" />
          </span>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <div
          className={cn(
            "font-display tabular-nums tracking-[-0.025em]",
            ausente
              ? "text-base font-medium text-muted-foreground"
              : "text-2xl font-bold leading-none text-foreground",
          )}
        >
          {valor}
        </div>
        {selo ? <div className="pt-0.5">{selo}</div> : null}
        {detalhe ? (
          <p className="text-xs leading-4 text-muted-foreground text-pretty">{detalhe}</p>
        ) : null}
      </div>
    </div>
  );
}
