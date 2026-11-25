"use client";

import { Inbox, RefreshCw } from "lucide-react";
import type { ComponentType, ReactNode, SVGProps } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { problemaDe } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Estado vazio honesto: explica por que não há dados e o que fazer. */
export function EstadoVazio({
  titulo,
  children,
  acao,
  icone: Icone = Inbox,
  className,
}: {
  titulo: ReactNode;
  children?: ReactNode;
  acao?: ReactNode;
  icone?: ComponentType<SVGProps<SVGSVGElement>>;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "rounded-xl border border-dashed border-border-strong bg-surface px-6 py-11 text-center shadow-[var(--shadow-card)]",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="mx-auto inline-flex size-11 items-center justify-center rounded-xl border bg-surface-subtle text-muted-foreground"
      >
        <Icone className="size-5" />
      </span>
      <p className="mt-3.5 font-display text-base font-semibold text-foreground">{titulo}</p>
      {children ? (
        <div className="mx-auto mt-2 max-w-xl space-y-2 text-sm leading-6 text-muted-foreground text-pretty">
          {children}
        </div>
      ) : null}
      {acao ? <div className="mt-5 flex flex-wrap justify-center gap-3">{acao}</div> : null}
    </div>
  );
}

/** Falha ao carregar: mensagem da API (RFC 9457) e nova tentativa. */
export function EstadoErro({
  erro,
  aoTentarNovamente,
  tentando,
  className,
}: {
  erro: unknown;
  aoTentarNovamente: () => void;
  tentando: boolean;
  className?: string;
}) {
  return (
    <div className={cn("space-y-3", className)}>
      <AlertaProblema problema={problemaDe(erro)} />
      <Button variant="secondary" size="sm" onClick={aoTentarNovamente} carregando={tentando}>
        {tentando ? null : <RefreshCw aria-hidden="true" />}
        {tentando ? "Tentando novamente…" : "Tentar novamente"}
      </Button>
    </div>
  );
}

/** Esqueleto de tabela (anuncia o carregamento uma vez, para leitores de tela). */
export function CarregandoTabela({
  rotulo,
  linhas = 6,
  colunas = 5,
}: {
  rotulo: string;
  linhas?: number;
  colunas?: number;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="overflow-hidden rounded-xl border bg-surface shadow-[var(--shadow-card)]"
    >
      <span className="sr-only">{rotulo}</span>
      <div className="border-b bg-surface-subtle px-4 py-3">
        <Skeleton className="h-3 w-44" />
      </div>
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="flex gap-4 border-b px-4 py-3.5 last:border-b-0">
          {Array.from({ length: colunas }, (_, j) => (
            <Skeleton key={j} className={cn("h-4", j === 0 ? "w-20" : "flex-1")} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Esqueleto genérico para blocos. Sem `rotulo`, é só decorativo (um anúncio por grupo basta). */
export function CarregandoBloco({ rotulo, className }: { rotulo?: string; className?: string }) {
  return (
    <div
      role={rotulo ? "status" : undefined}
      aria-hidden={rotulo ? undefined : true}
      className={cn("rounded-xl border bg-surface p-5 shadow-[var(--shadow-card)]", className)}
    >
      {rotulo ? <span className="sr-only">{rotulo}</span> : null}
      <Skeleton className="h-3 w-32" />
      <Skeleton className="mt-4 h-7 w-28" />
      <Skeleton className="mt-3 h-3 w-48" />
    </div>
  );
}
