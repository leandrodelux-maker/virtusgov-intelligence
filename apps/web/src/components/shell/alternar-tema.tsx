"use client";

import { Moon, Sun } from "lucide-react";

import { useTema } from "@/lib/tema";
import { cn } from "@/lib/utils";

/** Botão de alternância do tema escuro (aria-pressed indica o estado atual). */
export function AlternarTema({ className }: { className?: string }) {
  const { escuro, definir } = useTema();
  const Icone = escuro ? Sun : Moon;
  return (
    <button
      type="button"
      aria-pressed={escuro}
      onClick={() => definir(escuro ? "claro" : "escuro")}
      title={escuro ? "Usar tema claro" : "Usar tema escuro"}
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground",
        className,
      )}
    >
      <Icone className="size-4" aria-hidden="true" />
      <span className="sr-only">Tema escuro</span>
    </button>
  );
}
