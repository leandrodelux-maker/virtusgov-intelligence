"use client";

import { FileSearch, ListChecks } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useAnoSelecionado } from "@/components/shell/seletor-exercicio";
import { comAno } from "@/lib/exercicio";
import { cn } from "@/lib/utils";

const SECOES = [
  { href: "/compras", rotulo: "Pesquisa de preços", icone: FileSearch },
  { href: "/compras/contratacoes", rotulo: "Contratações (PNCP)", icone: ListChecks },
] as const;

/** Seções do módulo (links com aria-current; cada seção tem a própria URL e filtros). */
export function NavegacaoCompras() {
  const caminho = usePathname();
  const ano = useAnoSelecionado();
  return (
    <nav aria-label="Seções de compras e preços" className="border-b">
      {/* duas colunas iguais no celular: os dois links cabem lado a lado em 360 px */}
      <ul className="grid grid-cols-2 gap-x-1 sm:flex sm:flex-wrap">
        {SECOES.map((secao) => {
          const atual = caminho === secao.href;
          const Icone = secao.icone;
          return (
            <li key={secao.href}>
              <Link
                href={comAno(secao.href, ano)}
                aria-current={atual ? "page" : undefined}
                className={cn(
                  "relative inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-t-md px-2 text-xs font-medium outline-offset-[-2px] sm:w-auto sm:justify-start sm:gap-2 sm:px-3 sm:text-sm",
                  atual
                    ? "text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary"
                    : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                )}
              >
                <Icone className={cn("size-4 shrink-0", atual && "text-primary")} aria-hidden="true" />
                {secao.rotulo}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
