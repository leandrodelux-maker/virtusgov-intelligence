"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Painel suspenso no padrão "disclosure": botão com aria-expanded/aria-controls e conteúdo
 * navegável por Tab. Fecha com Esc (devolvendo o foco ao botão), clique fora ou foco fora.
 */
export interface SuspensoProps {
  /** Conteúdo do botão. */
  gatilho: ReactNode;
  /** Nome acessível do botão quando o conteúdo visível não basta. */
  rotuloGatilho?: string;
  classeGatilho?: string;
  classePainel?: string;
  alinhamento?: "inicio" | "fim";
  children: (fechar: () => void) => ReactNode;
}

export function Suspenso({
  gatilho,
  rotuloGatilho,
  classeGatilho,
  classePainel,
  alinhamento = "fim",
  children,
}: SuspensoProps) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const idPainel = useId();
  const idBotao = `${idPainel}-gatilho`;

  useEffect(() => {
    if (!aberto) return;
    const aoTocarFora = (evento: PointerEvent) => {
      if (!raiz.current?.contains(evento.target as Node)) setAberto(false);
    };
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") {
        setAberto(false);
        document.getElementById(idBotao)?.focus();
      }
    };
    document.addEventListener("pointerdown", aoTocarFora);
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("pointerdown", aoTocarFora);
      document.removeEventListener("keydown", aoTeclar);
    };
  }, [aberto, idBotao]);

  // fecha e devolve o foco ao botão (sem ler refs durante a renderização)
  const fechar = () => {
    setAberto(false);
    document.getElementById(idBotao)?.focus();
  };

  return (
    <div
      ref={raiz}
      className="relative"
      onBlur={(evento) => {
        const destino = evento.relatedTarget as Node | null;
        if (destino && !evento.currentTarget.contains(destino)) setAberto(false);
      }}
    >
      <button
        id={idBotao}
        type="button"
        aria-expanded={aberto}
        aria-controls={idPainel}
        aria-label={rotuloGatilho}
        onClick={() => setAberto((valor) => !valor)}
        className={classeGatilho}
      >
        {gatilho}
      </button>
      <div
        id={idPainel}
        hidden={!aberto}
        tabIndex={-1}
        className={cn(
          "absolute top-full z-40 mt-1.5 min-w-60 rounded-md border bg-surface py-1 text-foreground shadow-md focus:outline-none",
          alinhamento === "fim" ? "right-0" : "left-0",
          classePainel,
        )}
      >
        {aberto ? children(fechar) : null}
      </div>
    </div>
  );
}

/** Item clicável dentro de um Suspenso (botão ou link estilizado). */
export const classeItemSuspenso =
  "flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-foreground hover:bg-surface-muted focus-visible:-outline-offset-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground";
