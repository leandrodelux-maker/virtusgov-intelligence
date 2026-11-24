"use client";

import type { components } from "@virtusgov/contracts";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { repetir } from "./consultas";
import type { FiltrosFiscal } from "./filtros-fiscal";
import { useExecutarAutenticado } from "./session";

/**
 * Inteligência fiscal (packages/contracts › /fiscal): RREO do SICONFI (Tesouro Nacional) com
 * unidade explícita por observação, per capita só para valores em R$ (população do MESMO
 * exercício, informada pelo SICONFI) e o extrato de entregas do ente.
 */
type Esquemas = components["schemas"];
export type RespostaRreo = Esquemas["Resposta"];
export type ObservacaoFiscal = Esquemas["Observacao"];
export type EntregaFiscal = Esquemas["Entrega"];

/** Código da fonte SICONFI no catálogo (public_data.sources). */
export const FONTE_SICONFI = "siconfi";

export interface ChaveSerie {
  municipio_ibge: string;
  anexo: string;
  conta: string;
  coluna: string;
}

export const CHAVES_FISCAL = {
  rreo: (filtros: FiltrosFiscal) => ["fiscal", "rreo", filtros] as const,
  serie: (chave: ChaveSerie | null) => ["fiscal", "serie", chave] as const,
};

/** Só consulta com município e exercício (obrigatórios na API). */
export function useRreo(filtros: FiltrosFiscal) {
  const executar = useExecutarAutenticado();
  const completo = Boolean(filtros.municipio_ibge && filtros.exercicio);
  return useQuery({
    queryKey: CHAVES_FISCAL.rreo(filtros),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/fiscal/rreo", {
          params: {
            query: {
              municipio_ibge: filtros.municipio_ibge ?? "",
              exercicio: filtros.exercicio ?? 0,
              periodo: filtros.periodo,
              anexo: filtros.anexo,
              conta: filtros.conta,
            },
          },
        }),
      ),
    enabled: completo,
    placeholderData: keepPreviousData,
    retry: repetir,
  });
}

/** Série comparável (todos os exercícios/períodos) de uma conta e coluna do anexo. */
export function useSerieFiscal(chave: ChaveSerie | null) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_FISCAL.serie(chave),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/fiscal/serie", {
          params: {
            query: {
              municipio_ibge: chave?.municipio_ibge ?? "",
              anexo: chave?.anexo ?? "",
              conta: chave?.conta ?? "",
              coluna: chave?.coluna ?? "",
            },
          },
        }),
      ),
    enabled: Boolean(chave),
    retry: repetir,
  });
}
