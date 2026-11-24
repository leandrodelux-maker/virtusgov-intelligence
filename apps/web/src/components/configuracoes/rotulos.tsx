import { CircleCheck, CircleDashed, CircleX, Clock, Info, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { Rotulo } from "@/lib/regras-saas";

const ICONES: Record<Rotulo["variante"], LucideIcon> = {
  sucesso: CircleCheck,
  aviso: Clock,
  erro: CircleX,
  info: Info,
  neutro: CircleDashed,
};

/** Selo de situação (cobrança, organização, fatura, publicação, solicitação): ícone + texto. */
export function SeloSituacao({ descricao, icone }: { descricao: Rotulo; icone?: LucideIcon }) {
  const Icone = icone ?? ICONES[descricao.variante];
  return (
    <Badge variant={descricao.variante}>
      <Icone aria-hidden="true" />
      {descricao.rotulo}
    </Badge>
  );
}
