import { TriangleAlert } from "lucide-react";
import { useId } from "react";

import { cn } from "@/lib/utils";

/**
 * Uso vs. limite: o texto ("3 de 10 (30%)") é a informação; a barra é só reforço visual
 * (aria-hidden). Cores: normal, atenção a partir de 80% e perigo acima do limite — sempre com
 * texto explícito ("Acima do limite"), nunca só cor.
 */
export function BarraUso({
  rotulo,
  valor,
  percentual,
  acima,
  nota,
  rotuloAcima = "Acima do limite do plano",
  className,
}: {
  rotulo: string;
  /** Texto exato do uso e do limite, já formatado na unidade (ex.: "12,5 MB de 100 MB"). */
  valor: string;
  /** Percentual inteiro; null quando o limite é zero. */
  percentual: number | null;
  acima: boolean;
  nota?: string;
  rotuloAcima?: string;
  className?: string;
}) {
  const idNota = useId();
  const largura = percentual === null ? (acima ? 100 : 0) : Math.min(100, Math.max(0, percentual));
  const atencao = !acima && percentual !== null && percentual >= 80;
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-medium" aria-describedby={nota ? idNota : undefined}>
          {rotulo}
        </p>
        <p className="text-sm tabular-nums">
          {valor}
          {percentual !== null ? <span className="text-muted-foreground"> ({percentual}%)</span> : null}
        </p>
      </div>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-surface-muted">
        <div
          className={cn("h-full rounded-full", acima ? "bg-danger" : atencao ? "bg-warning" : "bg-primary")}
          style={{ width: `${largura}%` }}
        />
      </div>
      {acima ? (
        <p className="flex items-center gap-1.5 text-xs font-medium text-danger">
          <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {rotuloAcima}
        </p>
      ) : atencao ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <TriangleAlert className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
          Próximo do limite (80% ou mais).
        </p>
      ) : null}
      {nota ? (
        <p id={idNota} className="text-xs leading-5 text-muted-foreground">
          {nota}
        </p>
      ) : null}
    </div>
  );
}
