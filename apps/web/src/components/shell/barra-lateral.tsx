"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";

import { Marca } from "@/components/marca";
import { ROTAS } from "@/lib/auth";
import { comAno } from "@/lib/exercicio";
import { useBarraLateralRecolhida } from "@/lib/tema";
import { cn } from "@/lib/utils";

import { NavegacaoPrincipal } from "./navegacao-principal";

export const ID_BARRA_LATERAL = "barra-lateral";

/**
 * Barra lateral executiva (desktop >= lg). Recolhível sem salto visual: o estado é aplicado
 * em <html> antes da primeira pintura.
 */
export function BarraLateral({
  adminPlataforma,
  ano,
}: {
  adminPlataforma: boolean;
  ano: number | null;
}) {
  const { recolhida, alternar } = useBarraLateralRecolhida();
  const Icone = recolhida ? PanelLeftOpen : PanelLeftClose;
  const rotulo = recolhida ? "Expandir barra lateral" : "Recolher barra lateral";

  return (
    <div
      className={cn(
        "hidden w-64 shrink-0 border-r border-sidebar-border bg-sidebar lg:block",
        "transition-[width] duration-150 motion-reduce:transition-none recolhida:w-16",
      )}
    >
      <aside
        id={ID_BARRA_LATERAL}
        aria-label="Barra lateral"
        className="sticky top-0 flex h-dvh flex-col text-sidebar-foreground"
      >
        <div className="flex h-14 shrink-0 items-center border-b border-sidebar-border px-4 recolhida:justify-center recolhida:px-0">
          <Link
            href={comAno(ROTAS.painel, ano)}
            aria-label="VirtusGov Intelligence — Visão geral"
            className="rounded-md outline-offset-4 focus-visible:outline-accent"
          >
            <Marca variante="sidebar" className="recolhida:[&>span]:hidden" />
          </Link>
        </div>

        <NavegacaoPrincipal adminPlataforma={adminPlataforma} ano={ano} recolhivel />

        <div className="shrink-0 border-t border-sidebar-border p-2.5">
          <button
            type="button"
            onClick={alternar}
            aria-expanded={!recolhida}
            aria-controls={ID_BARRA_LATERAL}
            aria-label={rotulo}
            title={rotulo}
            className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm text-sidebar-foreground/80 outline-offset-[-2px] transition-colors hover:bg-sidebar-elevated hover:text-white focus-visible:outline-accent recolhida:justify-center recolhida:px-0"
          >
            <Icone className="size-4 shrink-0" aria-hidden="true" />
            <span className="recolhida:sr-only">Recolher</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
