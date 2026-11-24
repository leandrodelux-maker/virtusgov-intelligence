"use client";

import type { components } from "@virtusgov/contracts";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { repetir } from "./consultas";
import {
  LIMITE_PADRAO_CONTRATACOES,
  type FiltrosContratacoes,
  type FiltrosPrecos,
} from "./filtros-compras";
import { useExecutarAutenticado } from "./session";

/**
 * Compras públicas (PNCP) e banco de preços (packages/contracts › /precos, /contratacoes).
 * A pesquisa de preços é SUBSÍDIO: não substitui a pesquisa de preços oficial exigida pela
 * legislação e pelas normas do órgão. Valores são estimativas unitárias informadas no PNCP.
 */
type Esquemas = components["schemas"];
export type PesquisaPrecos = Esquemas["Pesquisa"];
export type GrupoPrecos = Esquemas["Grupo"];
export type ItemAmostra = Esquemas["ItemAmostra"];
export type EstatisticasPrecos = Esquemas["Estatisticas"];
export type Contratacao = Esquemas["ContratacaoOut"];

/** Código da fonte PNCP no catálogo (public_data.sources). */
export const FONTE_PNCP = "pncp.consulta";

export const CHAVES_COMPRAS = {
  pesquisa: (filtros: FiltrosPrecos) => ["precos", "pesquisa", filtros] as const,
  contratacoes: (filtros: FiltrosContratacoes) => ["contratacoes", "lista", filtros] as const,
};

/** Só consulta quando há termo válido (a API exige ao menos 3 caracteres). */
export function usePesquisaPrecos(filtros: FiltrosPrecos) {
  const executar = useExecutarAutenticado();
  const termo = filtros.termo;
  return useQuery({
    queryKey: CHAVES_COMPRAS.pesquisa(filtros),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/precos/pesquisa", {
          params: {
            query: {
              termo: termo ?? "",
              unidade: filtros.unidade,
              uf: filtros.uf,
              municipio_ibge: filtros.municipio_ibge,
              desde: filtros.desde,
              ate: filtros.ate,
              modalidade: filtros.modalidade,
            },
          },
        }),
      ),
    enabled: Boolean(termo),
    placeholderData: keepPreviousData,
    retry: repetir,
  });
}

export function useContratacoes(filtros: FiltrosContratacoes) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_COMPRAS.contratacoes(filtros),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/contratacoes", {
          params: {
            query: {
              municipio_ibge: filtros.municipio_ibge,
              uf: filtros.uf,
              limit: filtros.limit ?? LIMITE_PADRAO_CONTRATACOES,
            },
          },
        }),
      ),
    placeholderData: keepPreviousData,
    retry: repetir,
  });
}
