import { Database, Layers, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";

import { ApiStatus } from "@/components/api-status";
import { Marca } from "@/components/marca";
import { AlternarTema } from "@/components/shell/alternar-tema";

/** Compromissos estruturais da plataforma (princípios de governança, nunca métricas fictícias). */
const PILARES = [
  {
    icone: Database,
    titulo: "Proveniência verificável",
    detalhe: "Fonte oficial, cobertura territorial e data de atualização visíveis em cada dado.",
  },
  {
    icone: Layers,
    titulo: "Separação estrita de esferas",
    detalhe: "Dados federais, conciliação bancária e lançamentos locais jamais se misturam.",
  },
  {
    icone: ShieldCheck,
    titulo: "Governança multi-organização",
    detalhe: "Acesso segregado por organização, papel e verificação em duas etapas.",
  },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[minmax(0,5.2fr)_minmax(0,6.8fr)]">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:text-foreground focus:shadow-md"
      >
        Pular para o conteúdo
      </a>

      {/* Coluna institucional (desktop) — composição editorial Midnight Navy com geometria meridiana */}
      <aside
        aria-label="Sobre o VirtusGov Intelligence"
        className="relative hidden overflow-hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:justify-between lg:gap-10 lg:px-12 lg:py-11 xl:px-16"
      >
        {/* Malha geométrica sutil de precisão institucional (decorativa) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 640 900"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 size-full opacity-[0.14]"
        >
          <defs>
            <pattern id="malha-vg" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M48 0H0V48" stroke="#94A3B8" strokeWidth="0.6" strokeOpacity="0.45" />
            </pattern>
            <radialGradient id="luz-vg" cx="15%" cy="18%" r="65%">
              <stop offset="0%" stopColor="#2DD4BF" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#08101E" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="640" height="900" fill="url(#malha-vg)" />
          <rect width="640" height="900" fill="url(#luz-vg)" />
          {/* Linhas prismáticas meridianas de referência ao símbolo */}
          <path
            d="M440 -40L640 76V308L440 424L240 308V76L440 -40Z"
            stroke="#2DD4BF"
            strokeWidth="1"
            strokeOpacity="0.45"
          />
          <path
            d="M440 44L568 118V266L440 340L312 266V118L440 44Z"
            stroke="#94A3B8"
            strokeWidth="0.9"
            strokeOpacity="0.35"
          />
          <circle cx="440" cy="192" r="4" fill="#2DD4BF" fillOpacity="0.7" />
        </svg>

        <div className="relative z-10 flex items-center justify-between">
          <Marca variante="sidebar" />
          <span className="rounded-full border border-teal-400/25 bg-teal-400/10 px-2.5 py-0.5 text-[0.6875rem] font-medium tracking-wide text-teal-200">
            Ambiente institucional
          </span>
        </div>

        <div className="relative z-10 max-w-md space-y-7">
          <div className="space-y-4">
            <span aria-hidden="true" className="block h-[3px] w-11 rounded-full bg-accent" />
            <p className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.03em] text-white text-balance xl:text-[2.125rem]">
              Inteligência pública para decisões governamentais de alta precisão.
            </p>
            <p className="text-[0.9375rem] leading-7 text-sidebar-foreground/78 text-pretty">
              Recursos federais, emendas, licitações, indicadores fiscais e dossiês administrativos
              organizados com rigor técnico e rastreabilidade completa.
            </p>
          </div>

          <ul className="space-y-4 border-t border-sidebar-border pt-6">
            {PILARES.map(({ icone: Icone, titulo, detalhe }) => (
              <li key={titulo} className="flex items-start gap-3.5">
                <span
                  aria-hidden="true"
                  className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-teal-400/20 bg-sidebar-elevated text-accent"
                >
                  <Icone className="size-4" />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-white">{titulo}</p>
                  <p className="text-xs leading-5 text-sidebar-foreground/72 text-pretty">
                    {detalhe}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs leading-5 text-sidebar-foreground/60">
          Acesso restrito a equipes autorizadas. Sessões auditadas e protegidas por controle de
          organização.
        </p>
      </aside>

      {/* Coluna do formulário */}
      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="flex items-center justify-between px-4 pt-5 sm:px-8 lg:justify-end">
          <div className="lg:hidden">
            <Marca />
          </div>
          <AlternarTema />
        </header>

        <main
          id="conteudo"
          className="flex flex-1 items-start justify-center px-4 py-8 sm:px-8 sm:py-12 lg:items-center"
        >
          <div className="cartao-superficie w-full max-w-[440px] p-6 sm:p-8">{children}</div>
        </main>

        <footer className="flex flex-col gap-3 border-t bg-surface/60 px-4 py-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p className="max-w-xl leading-5">
            Ambiente institucional VirtusGov. Dúvidas de acesso: fale com o administrador da sua
            organização ou solicite acesso institucional pela plataforma.
          </p>
          <ApiStatus />
        </footer>
      </div>
    </div>
  );
}
