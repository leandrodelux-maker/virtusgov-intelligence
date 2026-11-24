"use client";

import type { components } from "@virtusgov/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { repetir } from "./consultas";
import type { CorpoConfiguracaoIA } from "./regras-ia";
import { useExecutarAutenticado } from "./session";

/**
 * Assistente IA documental (packages/contracts › /api/v1/ia). Perguntas e respostas são
 * PRIVADAS da organização ativa (RLS): cada pessoa vê as próprias; quem revisa ou audita vê as
 * da organização. Provedor e chave ficam só no servidor — o navegador nunca recebe segredo.
 */
type Esquemas = components["schemas"];
export type PoliticaIA = Esquemas["Politica"];
export type ConfiguracaoIA = Esquemas["ConfiguracaoIA"];
export type RespostaIA = Esquemas["RespostaIA"];
export type AfirmacaoIA = Esquemas["Afirmacao"];
export type CitacaoIA = Esquemas["Citacao"];
export type VerificacaoIA = Esquemas["VerificacaoIA"];
export type UsoIA = Esquemas["UsoIA"];
export type Reindexacao = Esquemas["ReindexacaoOut"];

export const LIMITE_HISTORICO_PADRAO = 30;
export const LIMITE_HISTORICO_MAXIMO = 100;

export const CHAVES_IA = {
  politica: ["ia", "politica"] as const,
  configuracao: ["ia", "configuracao"] as const,
  historico: (limite: number) => ["ia", "historico", limite] as const,
  todosHistoricos: ["ia", "historico"] as const,
};

export function usePoliticaIA() {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_IA.politica,
    queryFn: () => executar((c) => c.GET("/api/v1/ia/politica")),
    staleTime: 10 * 60_000,
    retry: repetir,
  });
}

export function useConfiguracaoIA() {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_IA.configuracao,
    queryFn: () => executar((c) => c.GET("/api/v1/ia/configuracao")),
    retry: repetir,
  });
}

export function useSalvarConfiguracaoIA() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (corpo: CorpoConfiguracaoIA) =>
      executar((c) => c.PUT("/api/v1/ia/configuracao", { body: corpo })),
    onSuccess: (config) => queryClient.setQueryData(CHAVES_IA.configuracao, config),
  });
}

export function usePerguntarIA() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ pergunta, dossieId }: { pergunta: string; dossieId: string | null }) =>
      executar((c) =>
        c.POST("/api/v1/ia/perguntas", { body: { pergunta, dossie_id: dossieId } }),
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: CHAVES_IA.todosHistoricos }),
        // o gasto do mês muda quando há provedor
        queryClient.invalidateQueries({ queryKey: CHAVES_IA.configuracao }),
      ]),
  });
}

export function useHistoricoIA(limite: number, habilitada = true) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_IA.historico(limite),
    queryFn: () =>
      executar((c) => c.GET("/api/v1/ia/perguntas", { params: { query: { limite } } })),
    enabled: habilitada,
    retry: repetir,
  });
}

export function useRevisarRespostaIA() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, nota }: { id: string; nota: string }) =>
      executar((c) =>
        c.POST("/api/v1/ia/perguntas/{pergunta_id}/revisao", {
          params: { path: { pergunta_id: id } },
          body: { nota },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAVES_IA.todosHistoricos }),
  });
}

export function useIndexarDocumentos() {
  const executar = useExecutarAutenticado();
  return useMutation({
    mutationFn: () => executar((c) => c.POST("/api/v1/ia/indexar")),
  });
}
