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
  "group relative flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-[0.84375rem] transition-colors outline-offset-[-2px] focus-visible:outline-accent";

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
    <nav aria-label="Navegação principal" className="min-h-0 flex-1 overflow-y-auto px-2.5 py-4">
      {navegacaoVisivel(adminPlataforma).map((grupo) => {
        const idGrupo = `${prefixo}-${grupo.titulo}`;
        return (
          <div key={grupo.titulo} className="mb-5 last:mb-0">
            <p
              id={idGrupo}
              className={cn(
                "px-3 pb-1.5 text-[0.65625rem] font-semibold uppercase tracking-[0.14em] text-sidebar-foreground/55",
                recolhivel && "recolhida:sr-only",
              )}
            >
              {grupo.titulo}
            </p>
            {recolhivel ? (
              <span
                aria-hidden="true"
                className="mx-3 mb-2 hidden border-t border-sidebar-border recolhida:block"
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
                        className={cn(classeItem, "cursor-not-allowed text-sidebar-foreground/50")}
                        onMouseEnter={(e) => mostrarDica(e, `${item.rotulo} — ${ROTULO_EM_BREVE}`)}
                        onMouseLeave={esconderDica}
                      >
                        <Icone className="size-4 shrink-0" aria-hidden="true" />
                        {rotulo(item)}
                        <span
                          className={cn(
                            "shrink-0 rounded-full border border-sidebar-foreground/20 px-1.5 text-[0.5625rem] font-medium uppercase leading-4 tracking-wide text-sidebar-foreground/65",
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
                          ? "bg-sidebar-elevated font-medium text-white shadow-[inset_0_0_0_1px_rgb(45_212_191/0.22)]"
                          : "text-sidebar-foreground/80 hover:bg-sidebar-elevated/70 hover:text-white",
                      )}
                    >
                      {ativo ? (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-accent"
                        />
                      ) : null}
                      <Icone
                        className={cn(
                          "size-4 shrink-0 transition-colors",
                          ativo
                            ? "text-accent"
                            : "text-sidebar-foreground/65 group-hover:text-sidebar-foreground",
                        )}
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
          className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-md bg-foreground px-2.5 py-1 text-xs font-medium text-background shadow-md"
        >
          {dica.texto}
        </span>
      ) : null}
    </nav>
  );
}
