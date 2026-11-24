"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState, type FocusEvent, type MouseEvent } from "react";

import { comAno } from "@/lib/exercicio";
import { itemAtivo, navegacaoVisivel, ROTULO_EM_BREVE, type ItemNavegacao } from "@/lib/navegacao";
import { cn } from "@/lib/utils";

interface Dica {
  texto: string;
  topo: number;
  esquerda: number;
}

interface NavegacaoPrincipalProps {
  adminPlataforma: boolean;
  /** Exercício selecionado: propagado nos links (`?ano=`). */
  ano: number | null;
  /** Na barra lateral (desktop) os rótulos somem quando recolhida; na gaveta, nunca. */
  recolhivel?: boolean;
  /** Fecha a gaveta móvel ao navegar. */
  aoNavegar?: () => void;
}

const classeItem =
  "group relative flex h-9 w-full items-center gap-2.5 rounded-md px-3 text-sm outline-offset-[-2px] focus-visible:outline-accent";

/**
 * Navegação principal (ESPECIFICACAO.md). Módulos ainda não implementados ficam visíveis,
 * desabilitados e marcados "Em breve" — nunca levam a páginas falsas.
 */
export function NavegacaoPrincipal({
  adminPlataforma,
  ano,
  recolhivel = false,
  aoNavegar,
}: NavegacaoPrincipalProps) {
  const caminho = usePathname();
  const prefixo = useId();
  const [dica, setDica] = useState<Dica | null>(null);

  // Dica visual (posição fixa, fora da área rolável) só com a barra recolhida; o nome
  // acessível de cada item já é o texto do rótulo.
  function mostrarDica(evento: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>, texto: string) {
    if (!recolhivel || !document.documentElement.hasAttribute("data-barra-lateral")) return;
    const caixa = evento.currentTarget.getBoundingClientRect();
    setDica({ texto, topo: caixa.top + caixa.height / 2, esquerda: caixa.right + 10 });
  }
  const esconderDica = () => setDica(null);

  function rotulo(item: ItemNavegacao) {
    return (
      <span className={cn("min-w-0 flex-1 truncate", recolhivel && "recolhida:sr-only")}>
        {item.rotulo}
      </span>
    );
  }

  return (
    <nav aria-label="Navegação principal" className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
      {navegacaoVisivel(adminPlataforma).map((grupo) => {
        const idGrupo = `${prefixo}-${grupo.titulo}`;
        return (
          <div key={grupo.titulo} className="mb-4 last:mb-0">
            <p
              id={idGrupo}
              className={cn(
                "px-3 pb-1.5 text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-sidebar-foreground/70",
                recolhivel && "recolhida:sr-only",
              )}
            >
              {grupo.titulo}
            </p>
            {recolhivel ? (
              <span
                aria-hidden="true"
                className="mx-3 mb-2 hidden border-t border-sidebar-foreground/15 recolhida:block"
              />
            ) : null}
            <ul aria-labelledby={idGrupo} className="space-y-0.5">
              {grupo.itens.map((item) => {
                const Icone = item.icone;
                if (!item.href) {
                  return (
                    <li key={item.rotulo}>
                      <span
                        aria-disabled="true"
                        className={cn(classeItem, "cursor-not-allowed text-sidebar-foreground/60")}
                        onMouseEnter={(e) => mostrarDica(e, `${item.rotulo} — ${ROTULO_EM_BREVE}`)}
                        onMouseLeave={esconderDica}
                      >
                        <Icone className="size-4 shrink-0" aria-hidden="true" />
                        {rotulo(item)}
                        <span
                          className={cn(
                            "shrink-0 rounded-sm border border-sidebar-foreground/25 px-1 text-[0.5625rem] font-medium uppercase leading-4 tracking-wide text-sidebar-foreground/70",
                            recolhivel && "recolhida:sr-only",
                          )}
                        >
                          {ROTULO_EM_BREVE}
                        </span>
                      </span>
                    </li>
                  );
                }
                const ativo = itemAtivo(item.href, caminho);
                return (
                  <li key={item.rotulo}>
                    <Link
                      href={comAno(item.href, ano)}
                      aria-current={ativo ? (caminho === item.href ? "page" : "true") : undefined}
                      onClick={aoNavegar}
                      onMouseEnter={(e) => mostrarDica(e, item.rotulo)}
                      onMouseLeave={esconderDica}
                      onFocus={(e) => mostrarDica(e, item.rotulo)}
                      onBlur={esconderDica}
                      className={cn(
                        classeItem,
                        ativo
                          ? "bg-sidebar-foreground/12 font-medium text-sidebar-foreground"
                          : "text-sidebar-foreground/85 hover:bg-sidebar-foreground/8 hover:text-sidebar-foreground",
                      )}
                    >
                      {ativo ? (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent"
                        />
                      ) : null}
                      <Icone
                        className={cn("size-4 shrink-0", ativo && "text-accent")}
                        aria-hidden="true"
                      />
                      {rotulo(item)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {dica ? (
        <span
          aria-hidden="true"
          style={{ top: dica.topo, left: dica.esquerda }}
          className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-sm bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md"
        >
          {dica.texto}
        </span>
      ) : null}
    </nav>
  );
}
