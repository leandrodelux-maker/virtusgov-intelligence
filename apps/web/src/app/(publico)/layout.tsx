import Link from "next/link";
import type { ReactNode } from "react";

import { ApiStatus } from "@/components/api-status";
import { Marca } from "@/components/marca";
import { AlternarTema } from "@/components/shell/alternar-tema";

/**
 * Páginas públicas de leitura (portal da organização): sem login e fora do shell autenticado.
 * Coluna larga para os resumos publicados; a identidade da organização vem de cada página.
 */
export default function PublicoLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:text-foreground"
      >
        Pular para o conteúdo
      </a>
      <header className="sticky top-0 z-30 border-b border-border/85 bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Marca />
          <div className="flex items-center gap-3">
            <span className="rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Portal público
            </span>
            <AlternarTema />
          </div>
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 focus:outline-none sm:px-6">
        {children}
      </main>
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            Resumos publicados pela própria organização e aprovados por pessoa diferente de quem os preparou.
            Horários de Brasília.{" "}
            <Link href="/solicitar-acesso" className="font-medium text-primary underline-offset-4 hover:underline">
              Sua instituição quer usar o VirtusGov?
            </Link>
          </p>
          <ApiStatus />
        </div>
      </footer>
    </div>
  );
}
