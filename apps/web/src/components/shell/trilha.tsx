"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { comAno } from "@/lib/exercicio";
import { trilhaPara } from "@/lib/navegacao";
import { cn } from "@/lib/utils";

/** Trilha (breadcrumb). No celular mostra só a página atual. */
export function Trilha({ ano, className }: { ano: number | null; className?: string }) {
  const passos = trilhaPara(usePathname());
  if (passos.length === 0) return <div className={className} />;
  return (
    <nav aria-label="Trilha de navegação" className={cn("min-w-0", className)}>
      <ol className="flex min-w-0 items-center gap-1.5 text-sm">
        {passos.map((passo, indice) => {
          const ultimo = indice === passos.length - 1;
          return (
            <li
              key={passo.rotulo}
              className={cn("flex min-w-0 items-center gap-1.5", !ultimo && "hidden sm:flex")}
            >
              {indice > 0 ? (
                // no celular só o último passo aparece: sem separador à esquerda
                <ChevronRight
                  className="hidden size-3.5 shrink-0 text-muted-foreground sm:block"
                  aria-hidden="true"
                />
              ) : null}
              {passo.href && !ultimo ? (
                <Link
                  href={comAno(passo.href, ano)}
                  className="truncate text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  {passo.rotulo}
                </Link>
              ) : (
                <span aria-current="page" className="truncate font-medium text-foreground">
                  {passo.rotulo}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
