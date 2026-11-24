"use client";

import { useCallback, useLayoutEffect, useSyncExternalStore } from "react";

import { ATRIBUTO_BARRA_LATERAL, CHAVE_BARRA_LATERAL, CHAVE_TEMA } from "./preferencias";

export type PreferenciaTema = "claro" | "escuro" | "sistema";

const ouvintes = new Set<() => void>();

function notificar() {
  for (const ouvinte of ouvintes) ouvinte();
}

function ler(chave: string): string | null {
  try {
    return window.localStorage.getItem(chave);
  } catch {
    return null; // armazenamento bloqueado: segue o padrão
  }
}

function gravar(chave: string, valor: string | null) {
  try {
    if (valor === null) window.localStorage.removeItem(chave);
    else window.localStorage.setItem(chave, valor);
  } catch {
    // sem armazenamento: a preferência vale só para esta página
  }
}

function consultaSistema(): MediaQueryList | null {
  try {
    return window.matchMedia("(prefers-color-scheme: dark)");
  } catch {
    return null;
  }
}

function lerPreferencia(): PreferenciaTema {
  const valor = ler(CHAVE_TEMA);
  return valor === "claro" || valor === "escuro" ? valor : "sistema";
}

/** Aplica `.dark` em <html> conforme a preferência (explícita ou do sistema). */
function aplicarTema() {
  const preferencia = lerPreferencia();
  const escuro =
    preferencia === "escuro" || (preferencia === "sistema" && Boolean(consultaSistema()?.matches));
  document.documentElement.classList.toggle("dark", escuro);
}

function aplicarBarraLateral() {
  const recolhida = ler(CHAVE_BARRA_LATERAL) === "recolhida";
  if (recolhida) document.documentElement.setAttribute(ATRIBUTO_BARRA_LATERAL, "recolhida");
  else document.documentElement.removeAttribute(ATRIBUTO_BARRA_LATERAL);
}

function inscrever(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  const consulta = consultaSistema();
  const aoMudarSistema = () => {
    if (lerPreferencia() === "sistema") aplicarTema();
    notificar();
  };
  // outra aba alterou a preferência
  const aoMudarArmazenamento = (evento: StorageEvent) => {
    if (evento.key === CHAVE_TEMA) aplicarTema();
    if (evento.key === CHAVE_BARRA_LATERAL) aplicarBarraLateral();
    notificar();
  };
  consulta?.addEventListener("change", aoMudarSistema);
  window.addEventListener("storage", aoMudarArmazenamento);
  return () => {
    ouvintes.delete(ouvinte);
    consulta?.removeEventListener("change", aoMudarSistema);
    window.removeEventListener("storage", aoMudarArmazenamento);
  };
}

const temaEscuroNoDom = () => document.documentElement.classList.contains("dark");
const barraRecolhidaNoDom = () =>
  document.documentElement.getAttribute(ATRIBUTO_BARRA_LATERAL) === "recolhida";

/**
 * Reaplica as preferências depois da hidratação. Em produção é redundante com o script do
 * <head>; em desenvolvimento, o Strict Mode remonta <html> e limpa os atributos aplicados.
 */
export function useAplicarPreferencias() {
  useLayoutEffect(() => {
    aplicarTema();
    aplicarBarraLateral();
    notificar();
  }, []);
}

export function useTema() {
  const escuro = useSyncExternalStore(inscrever, temaEscuroNoDom, () => false);
  const preferencia = useSyncExternalStore(inscrever, lerPreferencia, () => "sistema" as const);
  const definir = useCallback((nova: PreferenciaTema) => {
    gravar(CHAVE_TEMA, nova === "sistema" ? null : nova);
    aplicarTema();
    notificar();
  }, []);
  return { escuro, preferencia, definir };
}

export function useBarraLateralRecolhida() {
  const recolhida = useSyncExternalStore(inscrever, barraRecolhidaNoDom, () => false);
  const alternar = useCallback(() => {
    gravar(CHAVE_BARRA_LATERAL, barraRecolhidaNoDom() ? null : "recolhida");
    aplicarBarraLateral();
    notificar();
  }, []);
  return { recolhida, alternar };
}
