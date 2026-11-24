"use client";

import { TextField } from "@/components/ui/text-field";
import { normalizarCodigo } from "@/lib/auth";

interface CampoCodigoProps {
  id: string;
  valor: string;
  aoMudar: (valor: string) => void;
  erro?: string;
  rotulo?: string;
  descricao?: string;
}

/** Código TOTP de 6 dígitos: teclado numérico, preenchimento automático e só dígitos. */
export function CampoCodigo({
  id,
  valor,
  aoMudar,
  erro,
  rotulo = "Código de verificação",
  descricao = "Seis dígitos exibidos no seu aplicativo autenticador. O código muda a cada 30 segundos.",
}: CampoCodigoProps) {
  return (
    <TextField
      id={id}
      name="codigo"
      rotulo={rotulo}
      descricao={descricao}
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]*"
      // sem maxLength: colar "123 456" precisa chegar inteiro à normalização (6 dígitos)
      required
      value={valor}
      onChange={(e) => aoMudar(normalizarCodigo(e.target.value))}
      erro={erro}
      // dígitos espaçados e tabulares facilitam a conferência
      classeDoControle="max-w-56 text-lg tracking-[0.3em] tabular-nums md:text-lg"
    />
  );
}
