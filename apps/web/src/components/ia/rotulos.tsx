import {
  CircleCheck,
  CircleDashed,
  Clock,
  FileSearch,
  Lightbulb,
  Scale,
  SearchX,
  ShieldCheck,
  Sparkles,
  UserCheck,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { rotuloClassificacao, rotuloProvedor, varianteClassificacao } from "@/lib/regras-ia";

const ICONES: Record<string, LucideIcon> = {
  confirmado: CircleCheck,
  preliminar: CircleDashed,
  inferencia: Lightbulb,
  pendente: Clock,
  nao_encontrado: SearchX,
  requer_revisao_juridica: Scale,
};

/**
 * Classificação de uma afirmação ou verificação, com o rótulo da política (GET /ia/politica):
 * ícone + texto, nunca só cor. O texto quebra linha (rótulos longos em telas estreitas).
 */
export function SeloClassificacao({
  codigo,
  rotulos,
}: {
  codigo: string;
  rotulos: Record<string, string> | null | undefined;
}) {
  const Icone = ICONES[codigo] ?? CircleDashed;
  return (
    <Badge variant={varianteClassificacao(codigo)} className="whitespace-normal text-left">
      <Icone aria-hidden="true" />
      {rotuloClassificacao(codigo, rotulos)}
    </Badge>
  );
}

export function StatusRevisao({ status }: { status: string }) {
  return status === "revisada" ? (
    <Badge variant="sucesso">
      <UserCheck aria-hidden="true" />
      Revisada por pessoa
    </Badge>
  ) : (
    <Badge variant="aviso">
      <Clock aria-hidden="true" />
      Revisão humana pendente
    </Badge>
  );
}

/** Modo da resposta: extrativo (sem provedor, sem custo) ou provedor de IA configurado. */
export function SeloModo({ modo, provedor }: { modo: string; provedor?: string | null }) {
  return modo === "provedor" ? (
    <Badge variant="info">
      <Sparkles aria-hidden="true" />
      Provedor: {rotuloProvedor(provedor)}
    </Badge>
  ) : (
    <Badge>
      <FileSearch aria-hidden="true" />
      Modo extrativo
    </Badge>
  );
}

export function SeloVerificadoPeloSistema() {
  return (
    <Badge variant="neutro">
      <ShieldCheck aria-hidden="true" />
      Calculado pelo sistema
    </Badge>
  );
}
