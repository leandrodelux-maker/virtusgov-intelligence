import { CircleCheck, CircleDashed, CircleX, FileInput, TriangleAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { rotuloStatusLote } from "@/lib/modelos-importacao";

/** Status do lote: ícone + texto (nunca só cor). */
export function StatusLote({ status }: { status: string }) {
  const rotulo = rotuloStatusLote(status);
  switch (status) {
    case "validado":
      return (
        <Badge variant="info">
          <CircleDashed aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    case "com_erros":
      return (
        <Badge variant="aviso">
          <TriangleAlert aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    case "aprovado":
      return (
        <Badge variant="sucesso">
          <CircleCheck aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    case "rejeitado":
      return (
        <Badge variant="erro">
          <CircleX aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    default:
      return (
        <Badge variant="neutro">
          <FileInput aria-hidden="true" />
          {rotulo}
        </Badge>
      );
  }
}
