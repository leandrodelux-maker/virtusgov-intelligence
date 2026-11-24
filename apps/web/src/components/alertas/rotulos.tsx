import {
  CircleCheck,
  CircleDashed,
  CircleSlash,
  CircleX,
  Clock,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { descreverStatusEntrega } from "@/lib/assinaturas-alertas";

const ICONES = {
  pendente: Clock,
  enviando: LoaderCircle,
  enviado: CircleCheck,
  falha_temporaria: RotateCcw,
  falhou: CircleX,
  cancelado: CircleSlash,
} as const;

/** Status da entrega no outbox: ícone + texto (nunca só cor). */
export function StatusEntrega({ status }: { status: string }) {
  const { rotulo, variante } = descreverStatusEntrega(status);
  const Icone = ICONES[status as keyof typeof ICONES] ?? CircleDashed;
  return (
    <Badge variant={variante}>
      <Icone aria-hidden="true" />
      {rotulo}
    </Badge>
  );
}

/** Situação da assinatura (ativa, pausada ou descadastrada pelo link do e-mail). */
export function SituacaoAssinatura({
  ativa,
  descadastradaEm,
}: {
  ativa: boolean;
  descadastradaEm: string | null;
}) {
  if (descadastradaEm) {
    return (
      <Badge variant="neutro">
        <CircleSlash aria-hidden="true" />
        Descadastrada pelo link
      </Badge>
    );
  }
  return ativa ? (
    <Badge variant="sucesso">
      <CircleCheck aria-hidden="true" />
      Ativa
    </Badge>
  ) : (
    <Badge variant="aviso">
      <CircleDashed aria-hidden="true" />
      Pausada
    </Badge>
  );
}
