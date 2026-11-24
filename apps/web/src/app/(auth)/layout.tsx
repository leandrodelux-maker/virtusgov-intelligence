import type { ReactNode } from "react";

import { ApiStatus } from "@/components/api-status";
import { Marca } from "@/components/marca";

/** Compromissos da plataforma (princípios de produto, não indicadores). */
const PRINCIPIOS = [
  "Fonte oficial indicada em cada informação",
  "Cobertura e data de atualização explícitas",
  "Acesso segregado por organização e papel",
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-surface lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:text-foreground"
      >
        Pular para o conteúdo
      </a>

      {/* Coluna de identidade (desktop) */}
      <aside
        aria-label="Sobre o VirtusGov Intelligence"
        className="hidden bg-sidebar text-sidebar-foreground lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:justify-between lg:gap-12 lg:overflow-y-auto lg:px-12 lg:py-12 xl:px-16"
      >
        <Marca variante="sidebar" />
        <div className="max-w-md space-y-6">
          <span aria-hidden="true" className="block h-0.5 w-10 bg-accent" />
          <p className="text-3xl font-semibold leading-tight tracking-tight text-balance">
            Inteligência pública para a administração brasileira.
          </p>
          <p className="text-base leading-7 text-sidebar-foreground/75 text-pretty">
            Dados públicos organizados para apoiar as decisões da gestão, com a origem e a
            atualização de cada informação sempre à vista.
          </p>
          <ul className="border-t border-sidebar-foreground/15">
            {PRINCIPIOS.map((principio) => (
              <li
                key={principio}
                className="border-b border-sidebar-foreground/15 py-3 text-sm text-sidebar-foreground/85"
              >
                {principio}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs leading-5 text-sidebar-foreground/60">
          Ambiente de uso institucional. Acesso restrito a pessoas autorizadas.
        </p>
      </aside>

      {/* Coluna do formulário */}
      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="px-4 pt-6 sm:px-8 lg:hidden">
          <Marca />
        </header>
        <main
          id="conteudo"
          className="flex flex-1 items-start justify-center px-4 py-10 sm:px-8 sm:py-16 lg:items-center"
        >
          <div className="w-full max-w-[400px]">{children}</div>
        </main>
        <footer className="flex flex-col gap-3 border-t px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>Ambiente institucional VirtusGov. Dúvidas de acesso: fale com o administrador da sua organização ou, se ainda não tem acesso, solicite-o pela própria plataforma.</p>
          <ApiStatus />
        </footer>
      </div>
    </div>
  );
}
