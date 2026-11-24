"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

type Estado = "ocioso" | "copiado" | "falhou";

/** Copia um valor para a área de transferência, com retorno acessível (aria-live). */
export function BotaoCopiar({ valor, rotulo }: { valor: string; rotulo: string }) {
  const [estado, setEstado] = useState<Estado>("ocioso");

  async function copiar() {
    try {
      await navigator.clipboard.writeText(valor);
      setEstado("copiado");
    } catch {
      setEstado("falhou");
    }
    window.setTimeout(() => setEstado("ocioso"), 2500);
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button variant="secondary" size="sm" onClick={copiar}>
        {estado === "copiado" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {rotulo}
      </Button>
      <span role="status" className="text-xs text-muted-foreground">
        {estado === "copiado" ? "Copiado." : null}
        {estado === "falhou" ? "Não foi possível copiar. Selecione o texto e copie manualmente." : null}
      </span>
    </span>
  );
}
