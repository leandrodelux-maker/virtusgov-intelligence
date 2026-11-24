import { CircleCheck, CircleDashed, CircleSlash, CircleX, LoaderCircle, TriangleAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { rotuloStatusExecucao, rotuloStatusFonte } from "@/lib/consultas";

/** Status da fonte no catálogo: ícone + texto (nunca só cor). */
export function StatusFonte({ status }: { status: string }) {
  if (status === "ativo") {
    return (
      <Badge variant="sucesso">
        <CircleCheck aria-hidden="true" />
        {rotuloStatusFonte(status)}
      </Badge>
    );
  }
  if (status === "desativado") {
    return (
      <Badge variant="erro">
        <CircleSlash aria-hidden="true" />
        {rotuloStatusFonte(status)}
      </Badge>
    );
  }
  return (
    <Badge variant="aviso">
      <CircleDashed aria-hidden="true" />
      {rotuloStatusFonte(status)}
    </Badge>
  );
}

/** Status de uma execução de sincronização. */
export function StatusExecucao({ status }: { status: string }) {
  const rotulo = rotuloStatusExecucao(status);
  switch (status) {
    case "sucesso":
      return (
        <Badge variant="sucesso">
          <CircleCheck aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    case "falha":
      return (
        <Badge variant="erro">
          <CircleX aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    case "parcial":
      return (
        <Badge variant="aviso">
          <TriangleAlert aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    case "em_execucao":
      return (
        <Badge variant="info">
          <LoaderCircle aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    default:
      return <Badge>{rotulo}</Badge>;
  }
}
