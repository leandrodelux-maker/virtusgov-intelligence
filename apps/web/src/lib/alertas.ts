"use client";

import type { components } from "@virtusgov/contracts";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, executar } from "./api";
import type { NovaAssinaturaAlerta, TipoEvento } from "./assinaturas-alertas";
import { repetir } from "./consultas";
import { useExecutarAutenticado } from "./session";

/**
 * Alertas e relatórios (packages/contracts › /alertas, /relatorios). Assinaturas são OPT-IN e
 * pertencem ao próprio usuário (RLS); eventos vêm só de fontes ativas com contrato verificado e
 * trazem a verificação (registro bruto, versão e SHA-256); o registro de entregas mostra status,
 * tentativas, último erro e motivo de cancelamento.
 */
type Esquemas = components["schemas"];
export type TipoEventoAlerta = Esquemas["TipoEventoAlerta"];
export type EventoAlerta = Esquemas["EventoAlerta"];
export type AssinaturaAlerta = Esquemas["AssinaturaOut"];
export type AlteracaoAssinatura = Esquemas["AssinaturaPatch"];
export type EntregaAlerta = Esquemas["EntregaOut"];
export type RelatorioAlertas = Esquemas["RelatorioAlertas"];
export type FonteRelatorio = Esquemas["FonteRelatorio"];

export interface FiltrosEventos {
  tipo?: TipoEvento;
  municipio_ibge?: string;
  limite?: number;
}

export const LIMITE_PADRAO_EVENTOS = 50;
export const LIMITE_PADRAO_ENTREGAS = 50;

export const CHAVES_ALERTAS = {
  tipos: ["alertas", "tipos"] as const,
  eventos: (filtros: FiltrosEventos) => ["alertas", "eventos", filtros] as const,
  assinaturas: ["alertas", "assinaturas"] as const,
  entregas: (assinaturaId: string | null) => ["alertas", "entregas", assinaturaId] as const,
  relatorio: (inicio: string, fim: string) => ["relatorios", "alertas", inicio, fim] as const,
};

export function useTiposAlerta() {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_ALERTAS.tipos,
    queryFn: () => executar((c) => c.GET("/api/v1/alertas/tipos")),
    staleTime: 10 * 60_000,
    retry: repetir,
  });
}

export function useEventosAlerta(filtros: FiltrosEventos, habilitada = true) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_ALERTAS.eventos(filtros),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/alertas/eventos", {
          params: {
            query: {
              tipo: filtros.tipo,
              municipio_ibge: filtros.municipio_ibge,
              limite: filtros.limite ?? LIMITE_PADRAO_EVENTOS,
            },
          },
        }),
      ),
    enabled: habilitada,
    placeholderData: keepPreviousData,
    retry: repetir,
  });
}

export function useAssinaturas(habilitada = true) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_ALERTAS.assinaturas,
    queryFn: () => executar((c) => c.GET("/api/v1/alertas/assinaturas")),
    enabled: habilitada,
    retry: repetir,
  });
}

function useInvalidarAssinaturas() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: CHAVES_ALERTAS.assinaturas }),
      queryClient.invalidateQueries({ queryKey: ["alertas", "entregas"] }),
    ]);
}

export function useCriarAssinatura() {
  const executar = useExecutarAutenticado();
  const invalidar = useInvalidarAssinaturas();
  return useMutation({
    mutationFn: (dados: NovaAssinaturaAlerta) =>
      executar((c) => c.POST("/api/v1/alertas/assinaturas", { body: dados })),
    onSuccess: invalidar,
  });
}

export function useAlterarAssinatura() {
  const executar = useExecutarAutenticado();
  const invalidar = useInvalidarAssinaturas();
  return useMutation({
    mutationFn: ({ id, dados }: { id: string; dados: AlteracaoAssinatura }) =>
      executar((c) =>
        c.PATCH("/api/v1/alertas/assinaturas/{assinatura_id}", {
          params: { path: { assinatura_id: id } },
          body: dados,
        }),
      ),
    onSuccess: invalidar,
  });
}

export function useExcluirAssinatura() {
  const executar = useExecutarAutenticado();
  const invalidar = useInvalidarAssinaturas();
  return useMutation({
    mutationFn: (id: string) =>
      executar((c) =>
        c.DELETE("/api/v1/alertas/assinaturas/{assinatura_id}", {
          params: { path: { assinatura_id: id } },
        }),
      ),
    onSuccess: invalidar,
  });
}

export function useEntregas(assinaturaId: string | null, habilitada = true) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_ALERTAS.entregas(assinaturaId),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/alertas/entregas", {
          params: {
            query: { assinatura_id: assinaturaId ?? undefined, limite: LIMITE_PADRAO_ENTREGAS },
          },
        }),
      ),
    enabled: habilitada,
    placeholderData: keepPreviousData,
    retry: repetir,
  });
}

/**
 * Relatório por período. Cada consulta é registrada pela API (report_runs): não reconsulta ao
 * focar a janela, só quando o período muda ou o usuário pede.
 */
export function useRelatorioAlertas(periodo: { inicio: string; fim: string } | null) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_ALERTAS.relatorio(periodo?.inicio ?? "", periodo?.fim ?? ""),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/relatorios/alertas", {
          params: { query: { inicio: periodo?.inicio ?? "", fim: periodo?.fim ?? "" } },
        }),
      ),
    enabled: Boolean(periodo),
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    retry: repetir,
  });
}

export function urlRelatorioAlertasCsv(periodo: { inicio: string; fim: string }): string {
  const consulta = new URLSearchParams({ inicio: periodo.inicio, fim: periodo.fim });
  return `/api/v1/relatorios/alertas.csv?${consulta.toString()}`;
}

export function nomeRelatorioAlertasCsv(periodo: { inicio: string; fim: string }): string {
  return `alertas-${periodo.inicio.replaceAll("-", "")}-${periodo.fim.replaceAll("-", "")}.csv`;
}

/**
 * Descadastro pelo link do e-mail (rota PÚBLICA, sem sessão nem CSRF). O token vai só no
 * CORPO da requisição — nunca na URL, em logs ou no armazenamento do navegador.
 */
export function useDescadastrar() {
  return useMutation({
    mutationFn: (token: string) =>
      executar(api.POST("/api/v1/alertas/descadastrar", { body: { token } })),
    // o token fica só nesta mutação e sai da memória ao desmontar a página
    gcTime: 0,
  });
}
