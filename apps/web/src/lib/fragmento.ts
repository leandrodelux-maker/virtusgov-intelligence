"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Tokens de convite e de redefinição chegam no fragmento da URL (#token=...), que o navegador
 * não envia ao servidor nem a terceiros via Referer. Lemos uma vez, guardamos só em memória
 * (por caminho) e removemos o fragmento da barra de endereço.
 */
const capturados = new Map<string, string | null>();
const ouvintes = new Set<() => void>();

function capturar(): string | null {
  const { pathname, hash } = window.location;
  if (hash) {
    const token = new URLSearchParams(hash.slice(1)).get("token");
    if (token) capturados.set(pathname, token);
  }
  return capturados.get(pathname) ?? null;
}

function limparFragmento() {
  const { pathname, search, hash } = window.location;
  if (hash) window.history.replaceState(null, "", `${pathname}${search}`);
}

function inscrever(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

/**
 * Token do fragmento da página atual.
 * `undefined` = ainda não lido (servidor/hidratação); `null` = ausente.
 */
export function useTokenDoFragmento() {
  const token = useSyncExternalStore(inscrever, capturar, () => undefined);

  useEffect(() => {
    capturar(); // garante a captura antes de limpar a barra de endereço
    limparFragmento();
  }, []);

  /** Esquece o token desta página (após uso bem-sucedido ou link inválido). */
  const descartar = useCallback(() => {
    capturados.set(window.location.pathname, null);
    for (const ouvinte of ouvintes) ouvinte();
  }, []);

  return { token, descartar };
}
