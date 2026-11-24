"use client";

import { Suspense, useCallback, useEffect, useState, type ReactNode } from "react";

import { ApiStatus } from "@/components/api-status";
import { ErroDeSessao, EstadoCarregando } from "@/components/auth/estados";
import { Marca } from "@/components/marca";
import type { SessaoOut } from "@/lib/api";
import { regraPainel } from "@/lib/auth";
import { useGuarda } from "@/lib/session";

import { BarraLateral } from "./barra-lateral";
import { Cabecalho } from "./cabecalho";
import { ContextoSessaoAtiva } from "./contexto";
import { GavetaNavegacao } from "./gaveta-navegacao";
import { PaletaComandos } from "./paleta-comandos";
import { useAnoSelecionado } from "./seletor-exercicio";

const linkPular =
  "sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:text-foreground";

/**
 * Shell da área autenticada. A sessão é validada no cliente (cookie HttpOnly; GET /sessao):
 * sem sessão → /entrar; MFA pendente/obrigatório ou organização a escolher → fluxo de acesso.
 */
export function ShellAutenticado({ children }: { children: ReactNode }) {
  const guarda = useGuarda(regraPainel);

  if (guarda.erro || !guarda.sessao) {
    return (
      <EsqueletoShell>
        {guarda.erro ? (
          <ErroDeSessao
            erro={guarda.erro}
            aoTentarNovamente={() => guarda.recarregar()}
            tentando={guarda.recarregando}
          />
        ) : (
          <EstadoCarregando />
        )}
      </EsqueletoShell>
    );
  }

  return (
    <Suspense fallback={<EsqueletoShell><EstadoCarregando mensagem="Carregando…" /></EsqueletoShell>}>
      <Shell sessao={guarda.sessao}>{children}</Shell>
    </Suspense>
  );
}

/** Moldura estática enquanto a sessão é verificada (evita salto de leiaute). */
function EsqueletoShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <div
        aria-hidden="true"
        className="hidden w-64 shrink-0 bg-sidebar text-sidebar-foreground lg:block recolhida:w-16"
      >
        <div className="flex h-14 items-center border-b border-sidebar-foreground/10 px-4 recolhida:justify-center recolhida:px-0">
          <Marca variante="sidebar" className="recolhida:[&>span]:hidden" />
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="h-14 border-b bg-surface" />
        <main id="conteudo" className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}

function Shell({ sessao, children }: { sessao: SessaoOut; children: ReactNode }) {
  const ano = useAnoSelecionado();
  const [paletaAberta, setPaletaAberta] = useState(false);
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const fecharPaleta = useCallback(() => setPaletaAberta(false), []);
  const fecharGaveta = useCallback(() => setGavetaAberta(false), []);

  // Ctrl/Cmd+K abre (ou fecha) a busca global de qualquer página
  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      if ((evento.ctrlKey || evento.metaKey) && !evento.altKey && evento.key.toLowerCase() === "k") {
        evento.preventDefault();
        setGavetaAberta(false);
        setPaletaAberta((aberta) => !aberta);
      }
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, []);

  return (
    <ContextoSessaoAtiva.Provider value={sessao}>
      <div className="flex min-h-dvh">
        <a href="#conteudo" className={linkPular}>
          Pular para o conteúdo
        </a>
        <BarraLateral adminPlataforma={sessao.usuario.admin_plataforma} ano={ano} />

        <div className="flex min-w-0 flex-1 flex-col">
          <Cabecalho
            sessao={sessao}
            ano={ano}
            gavetaAberta={gavetaAberta}
            aoAbrirGaveta={() => setGavetaAberta(true)}
            aoAbrirPaleta={() => setPaletaAberta(true)}
          />
          {/* a chave remonta as páginas ao trocar de organização: nenhum dado da anterior fica na tela */}
          <main
            key={sessao.organizacao_ativa ?? "sem-organizacao"}
            id="conteudo"
            tabIndex={-1}
            className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 focus:outline-none sm:px-6 lg:px-8 lg:py-8"
          >
            {children}
          </main>
          <footer className="flex flex-col gap-2 border-t px-4 py-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <p>
              Dados públicos oficiais consolidados. Fonte e data de atualização indicadas em cada
              bloco; horários de Brasília.
            </p>
            <ApiStatus />
          </footer>
        </div>

        <GavetaNavegacao aberta={gavetaAberta} aoFechar={fecharGaveta} sessao={sessao} ano={ano} />
        <PaletaComandos
          aberta={paletaAberta}
          aoFechar={fecharPaleta}
          ano={ano}
          adminPlataforma={sessao.usuario.admin_plataforma}
        />
      </div>
    </ContextoSessaoAtiva.Provider>
  );
}
