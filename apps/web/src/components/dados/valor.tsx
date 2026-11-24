import { formatarMoeda, NAO_INFORMADO, temValor } from "@/lib/formatacao";
import { cn } from "@/lib/utils";

/** Valor monetário: "Não informado" (atenuado) quando ausente — nunca R$ 0,00. */
export function ValorMonetario({
  valor,
  className,
}: {
  valor: string | null | undefined;
  className?: string;
}) {
  if (!temValor(valor)) {
    return <span className={cn("text-muted-foreground", className)}>{NAO_INFORMADO}</span>;
  }
  return <span className={cn("tabular-nums", className)}>{formatarMoeda(valor)}</span>;
}
