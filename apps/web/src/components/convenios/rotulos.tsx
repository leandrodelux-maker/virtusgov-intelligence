import { CalendarCheck, CalendarClock, CalendarOff, CalendarX2, TriangleAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { descreverVigencia } from "@/lib/convenios";

/** Selo de vigência (ícone + texto): dias até o fim, encerrada ou datas incoerentes na fonte. */
export function SeloVigencia({
  dias,
  inconsistentes,
}: {
  dias: number | null;
  inconsistentes: boolean;
}) {
  const { rotulo, variante } = descreverVigencia(dias, inconsistentes);
  const Icone =
    variante === "erro"
      ? TriangleAlert
      : variante === "sucesso"
        ? CalendarCheck
        : variante === "aviso"
          ? CalendarClock
          : dias === null
            ? CalendarOff
            : CalendarX2;
  return (
    <Badge variant={variante}>
      <Icone aria-hidden="true" />
      {rotulo}
    </Badge>
  );
}
