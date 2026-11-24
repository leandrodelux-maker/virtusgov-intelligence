"use client";

import type { components } from "@virtusgov/contracts";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { repetir } from "./consultas";
import type { FiltrosPlanos } from "./filtros-transferencias";
import { useExecutarAutenticado } from "./session";

/**
 * Planos de ação das transferências especiais ("emendas PIX") do Transferegov, da base
 * consolidada (GET /api/v1/transferencias-especiais e /{plano_id}). Paginação por cursor:
 * `apos` = `next_cursor` da página anterior.
 */
type Esquemas = components["schemas"];
export type PlanoAcaoResumo = Esquemas["PlanoAcaoResumo"];
export type PlanoAcaoDetalhe = Esquemas["PlanoAcaoDetalhe"];
export type ExecutorPlano = Esquemas["ExecutorPlano"];
export type MetaPlano = Esquemas["MetaPlano"];

export const PAGINA_PLANOS = 50;

export const CHAVES_PLANOS = {
  lista: (filtros: FiltrosPlanos) => ["transferencias-especiais", "lista", filtros] as const,
  detalhe: (id: string) => ["transferencias-especiais", "detalhe", id] as const,
};

export function usePlanosAcao(filtros: FiltrosPlanos) {
  const executar = useExecutarAutenticado();
  return useInfiniteQuery({
    queryKey: CHAVES_PLANOS.lista(filtros),
    queryFn: ({ pageParam }) =>
      executar((c) =>
        c.GET("/api/v1/transferencias-especiais", {
          params: { query: { ...filtros, limit: PAGINA_PLANOS, apos: pageParam ?? undefined } },
        }),
      ),
    initialPageParam: null as number | null,
    getNextPageParam: (pagina) => pagina.next_cursor ?? undefined,
    placeholderData: keepPreviousData,
    retry: repetir,
  });
}

/** `id` vem da URL: só inteiros positivos chegam à API (demais → "não encontrado"). */
export function idPlanoValido(id: string): number | null {
  return /^[1-9]\d{0,17}$/.test(id) ? Number(id) : null;
}

export function usePlanoAcao(id: string) {
  const executar = useExecutarAutenticado();
  const numero = idPlanoValido(id);
  return useQuery({
    queryKey: CHAVES_PLANOS.detalhe(id),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/transferencias-especiais/{plano_id}", { params: { path: { plano_id: numero ?? 0 } } }),
      ),
    enabled: numero !== null,
    retry: repetir,
  });
}
