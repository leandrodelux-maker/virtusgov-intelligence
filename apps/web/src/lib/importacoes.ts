"use client";

import type { components } from "@virtusgov/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { repetir } from "./consultas";
import { enviarBinario } from "./envio-binario";
import { useExecutarAutenticado, useRequisicaoAutenticada } from "./session";

/**
 * Importações oficiais (packages/contracts › /importacoes): arquivo CSV enviado como corpo
 * binário `text/csv` para uma área de preparação PRIVADA da organização, mapeamento de colunas,
 * relatório de validação (erros por campo e duplicidades) e revisão humana com nota.
 * Nada é publicado automaticamente.
 */
type Esquemas = components["schemas"];
export type LoteImportacao = Esquemas["Lote"];
export type RelatorioLote = Esquemas["RelatorioImportacao"];
export type LinhaProblema = Esquemas["LinhaOut"];
export type DecisaoRevisao = Esquemas["RevisaoIn"]["decisao"];

export const CHAVES_IMPORTACOES = {
  lista: ["importacoes", "lista"] as const,
  lote: (id: string) => ["importacoes", "lote", id] as const,
};

const segmento = (valor: string) => encodeURIComponent(valor);

export function useLotes(habilitada = true) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_IMPORTACOES.lista,
    queryFn: () => executar((c) => c.GET("/api/v1/importacoes")),
    enabled: habilitada,
    retry: repetir,
  });
}

export function useLote(id: string) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_IMPORTACOES.lote(id),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/importacoes/{lote_id}", { params: { path: { lote_id: id } } }),
      ),
    retry: repetir,
  });
}

export function useEnviarLote() {
  const requisitar = useRequisicaoAutenticada();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      modelo,
      fonte,
      arquivo,
      aoProgresso,
    }: {
      modelo: string;
      fonte: string;
      arquivo: File;
      aoProgresso?: (fracao: number) => void;
    }) => {
      const consulta = new URLSearchParams({ modelo, fonte, nome: arquivo.name });
      return requisitar((csrf) =>
        enviarBinario<LoteImportacao>(`/api/v1/importacoes?${consulta.toString()}`, arquivo, {
          csrf,
          aoProgresso,
          tipoConteudo: "text/csv",
        }),
      );
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAVES_IMPORTACOES.lista }),
  });
}

export function useMapearLote(id: string) {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (mapeamento: Record<string, string>) =>
      executar((c) =>
        c.PUT("/api/v1/importacoes/{lote_id}/mapeamento", {
          params: { path: { lote_id: id } },
          body: { mapeamento },
        }),
      ),
    onSuccess: (relatorio) => {
      queryClient.setQueryData(CHAVES_IMPORTACOES.lote(id), relatorio);
      return queryClient.invalidateQueries({ queryKey: CHAVES_IMPORTACOES.lista });
    },
  });
}

export function useRevisarLote(id: string) {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ decisao, nota }: { decisao: DecisaoRevisao; nota: string | null }) =>
      executar((c) =>
        c.POST("/api/v1/importacoes/{lote_id}/revisao", {
          params: { path: { lote_id: id } },
          body: { decisao, nota },
        }),
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: CHAVES_IMPORTACOES.lote(id) }),
        queryClient.invalidateQueries({ queryKey: CHAVES_IMPORTACOES.lista }),
      ]),
  });
}

export function urlLote(id: string): string {
  return `/integracoes/importacoes/${segmento(id)}`;
}
