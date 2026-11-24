"use client";

import { useSyncExternalStore } from "react";

/**
 * Token de convite guardado durante o desvio para o login.
 *
 * Decisão: o token chega no fragmento (#token=...) e fica em memória na página /convite.
 * Só quando a pessoa precisa sair da página para entrar com uma conta existente
 * (`login_necessario`) ele é copiado para sessionStorage — escopo da aba, não enviado ao
 * servidor, apagado ao fechar a aba — com validade curta (30 min). É removido assim que o
 * convite é aceito, recusado como inválido ou descartado. Nunca vai para localStorage,
 * cookies, URL de consulta ou logs.
 */
const CHAVE = "virtusgov:convite-pendente";
const VALIDADE_MS = 30 * 60 * 1000;

interface Registro {
  token: string;
  expiraEm: number;
}

const ouvintes = new Set<() => void>();

function notificar() {
  for (const ouvinte of ouvintes) ouvinte();
}

function armazenamento(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null; // armazenamento bloqueado pelo navegador
  }
}

export function lerConvitePendente(): string | null {
  const store = armazenamento();
  const bruto = store?.getItem(CHAVE);
  if (!store || !bruto) return null;
  try {
    const registro = JSON.parse(bruto) as Partial<Registro>;
    if (typeof registro.token === "string" && (registro.expiraEm ?? 0) > Date.now()) {
      return registro.token;
    }
  } catch {
    // valor corrompido: descarta abaixo
  }
  store.removeItem(CHAVE);
  return null;
}

export function guardarConvitePendente(token: string): void {
  const registro: Registro = { token, expiraEm: Date.now() + VALIDADE_MS };
  try {
    armazenamento()?.setItem(CHAVE, JSON.stringify(registro));
  } catch {
    // sem armazenamento: o fluxo segue, mas a pessoa precisará abrir o link novamente
  }
  notificar();
}

export function descartarConvitePendente(): void {
  try {
    armazenamento()?.removeItem(CHAVE);
  } catch {
    // nada a fazer
  }
  notificar();
}

export function temConvitePendente(): boolean {
  return lerConvitePendente() !== null;
}

function inscrever(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

/** Token do convite aguardando login nesta aba (null no servidor e na hidratação). */
export function useTokenConvitePendente(): string | null {
  return useSyncExternalStore(inscrever, lerConvitePendente, () => null);
}

/** Há convite aguardando login nesta aba? */
export function useConvitePendente(): boolean {
  return useTokenConvitePendente() !== null;
}
