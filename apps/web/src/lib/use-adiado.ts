"use client";

import { useEffect, useState } from "react";

/** Valor que só acompanha `valor` depois de `atrasoMs` sem mudanças (debounce). */
export function useAdiado<T>(valor: T, atrasoMs = 300): T {
  const [adiado, setAdiado] = useState(valor);
  useEffect(() => {
    const id = window.setTimeout(() => setAdiado(valor), atrasoMs);
    return () => window.clearTimeout(id);
  }, [valor, atrasoMs]);
  return adiado;
}
