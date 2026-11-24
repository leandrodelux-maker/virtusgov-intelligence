"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

import { abreviarHash } from "@/lib/formatacao";
import { cn } from "@/lib/utils";

/**
 * Hash SHA-256 abreviado (o valor completo fica no `title` e é copiado pelo botão), para
 * conferência de integridade. O retorno da cópia é anunciado por aria-live.
 */
export function HashVerificavel({
  hash,
  descricao,
  caracteres = 12,
  className,
}: {
  hash: string;
  /** Completa o nome acessível do botão: "Copiar SHA-256 completo {descricao}" (ex.: "do arquivo x.csv"). */
  descricao: string;
  caracteres?: number;
  className?: string;
}) {
  const [copiado, setCopiado] = useState<boolean | null>(null);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
    window.setTimeout(() => setCopiado(null), 2500);
  }

  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <code title={hash} className="break-all font-mono text-xs">
        {abreviarHash(hash, caracteres)}
      </code>
      <button
        type="button"
        onClick={copiar}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-surface-muted hover:text-foreground"
      >
        {copiado ? (
          <Check className="size-3.5" aria-hidden="true" />
        ) : (
          <Copy className="size-3.5" aria-hidden="true" />
        )}
        <span className="sr-only">Copiar SHA-256 completo {descricao}</span>
      </button>
      <span role="status" className="sr-only">
        {copiado === true ? "SHA-256 copiado." : null}
        {copiado === false ? "Não foi possível copiar o SHA-256." : null}
      </span>
    </span>
  );
}
