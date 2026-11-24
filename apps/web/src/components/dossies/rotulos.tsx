import {
  Archive,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CircleX,
  ClipboardCheck,
  ClipboardList,
  ClipboardX,
  FileCheck2,
  FolderOpen,
  Hourglass,
  Send,
  TriangleAlert,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { rotuloStatusDossie, rotuloStatusElegibilidade, rotuloStatusPlano } from "@/lib/dossies";

/** Selos sempre com ícone + texto (nunca só cor). */
export function StatusDossie({ status }: { status: string }) {
  const rotulo = rotuloStatusDossie(status);
  switch (status) {
    case "aberto":
      return (
        <Badge variant="info">
          <FolderOpen aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    case "em_revisao":
      return (
        <Badge variant="aviso">
          <Hourglass aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    case "concluido":
      return (
        <Badge variant="sucesso">
          <CircleCheck aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    case "arquivado":
      return (
        <Badge>
          <Archive aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    default:
      return <Badge>{rotulo}</Badge>;
  }
}

export function StatusPlano({ status, prefixo = false }: { status: string; prefixo?: boolean }) {
  const texto = `${prefixo ? "Plano: " : ""}${rotuloStatusPlano(status)}`;
  switch (status) {
    case "aprovado":
      return (
        <Badge variant="sucesso">
          <ClipboardCheck aria-hidden="true" />
          {texto}
        </Badge>
      );
    case "rejeitado":
      return (
        <Badge variant="erro">
          <ClipboardX aria-hidden="true" />
          {texto}
        </Badge>
      );
    case "submetido":
      return (
        <Badge variant="info">
          <Send aria-hidden="true" />
          {texto}
        </Badge>
      );
    case "nao_registrado":
      return (
        <Badge variant="aviso">
          <TriangleAlert aria-hidden="true" />
          {texto}
        </Badge>
      );
    default:
      return (
        <Badge variant="aviso">
          <ClipboardList aria-hidden="true" />
          {texto}
        </Badge>
      );
  }
}

export function StatusElegibilidade({ status }: { status: string }) {
  const rotulo = rotuloStatusElegibilidade(status);
  switch (status) {
    case "confirmado_documentalmente":
      return (
        <Badge variant="sucesso">
          <FileCheck2 aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    case "condicionado":
      return (
        <Badge variant="aviso">
          <TriangleAlert aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    case "incompativel":
      return (
        <Badge variant="erro">
          <CircleX aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    case "nao_verificado":
      return (
        <Badge>
          <CircleHelp aria-hidden="true" />
          {rotulo}
        </Badge>
      );
    default:
      return (
        <Badge>
          <CircleDashed aria-hidden="true" />
          {rotulo}
        </Badge>
      );
  }
}
