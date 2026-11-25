"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Diálogo modal sobre o <dialog> nativo (showModal): foco preso no diálogo, fundo inerte,
 * Esc para fechar e devolução do foco ao elemento de origem — sem dependências.
 */
export const FOCO_INICIAL = { "data-foco-inicial": true } as const;
export interface DialogoProps {
  aberto: boolean;
  aoFechar: () => void;
  titulo: ReactNode;
  descricao?: ReactNode;
  /** "centro" (confirmações, paleta) ou gavetas laterais. */
  posicao?: "centro" | "direita" | "esquerda";
  /** Esconde o título visualmente (continua nomeando o diálogo). */
  tituloOculto?: boolean;
  /** Sem cabeçalho padrão (o conteúdo traz o próprio). */
  semCabecalho?: boolean;
  className?: string;
  children: ReactNode;
}

const POSICOES = {
  centro:
    "m-auto mt-[5dvh] max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg rounded-2xl border shadow-[var(--shadow-elevated)] sm:mt-[10vh] sm:max-h-[80dvh]",
  direita:
    "ml-auto mr-0 h-dvh max-h-dvh w-full max-w-2xl border-l shadow-[var(--shadow-elevated)] sm:w-[min(44rem,100%)]",
  esquerda:
    "mr-auto ml-0 h-dvh max-h-dvh w-[min(18.5rem,85vw)] max-w-none border-r shadow-[var(--shadow-elevated)]",
} as const;

export function Dialogo({
  aberto,
  aoFechar,
  titulo,
  descricao,
  posicao = "centro",
  tituloOculto = false,
  semCabecalho = false,
  className,
  children,
}: DialogoProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const idDescricao = useId();

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (aberto && !dialogo.open) {
      dialogo.showModal();
      dialogo.querySelector<HTMLElement>("[data-foco-inicial]")?.focus();
    }
    if (!aberto && dialogo.open) dialogo.close();
  }, [aberto]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={idTitulo}
      aria-describedby={descricao ? idDescricao : undefined}
      onClose={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar();
      }}
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar();
      }}
      className={cn(
        "bg-surface-elevated p-0 text-foreground open:flex open:flex-col",
        POSICOES[posicao],
        className,
      )}
    >
      {semCabecalho ? (
        <h2 id={idTitulo} className="sr-only">
          {titulo}
        </h2>
      ) : (
        <div className="flex items-start justify-between gap-4 border-b bg-surface-subtle/60 px-5 py-4">
          <div className={cn("min-w-0 space-y-1", tituloOculto && "sr-only")}>
            <h2 id={idTitulo} className="font-display text-base font-semibold leading-6">
              {titulo}
            </h2>
            {descricao ? (
              <p id={idDescricao} className="text-sm text-muted-foreground">
                {descricao}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={aoFechar}
            className="-mr-1 inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
            <span className="sr-only">Fechar</span>
          </button>
        </div>
      )}
      {semCabecalho && descricao ? (
        <p id={idDescricao} className="sr-only">
          {descricao}
        </p>
      ) : null}
      {aberto ? <div className="min-h-0 flex-1 overflow-y-auto">{children}</div> : null}
    </dialog>
  );
}

/**
 * Rodapé de ações de um diálogo: fica preso ao fim da área rolável (sticky).
 * Ordem padrão: [Cancelar] [Ação principal], alinhados à direita.
 */
export function RodapeDialogo({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-10 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-2 border-t bg-surface-elevated/95 px-5 py-3.5 backdrop-blur-xs",
        className,
      )}
    >
      {children}
    </div>
  );
}
