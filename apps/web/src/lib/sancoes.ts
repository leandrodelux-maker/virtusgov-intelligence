"use client";

import type { components } from "@virtusgov/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { repetir } from "./consultas";
import { useExecutarAutenticado } from "./session";

/**
 * Fornecedores e sanções (packages/contracts › /fornecedores/{cnpj}/sancoes): comprovante de
 * consulta aos cadastros CEIS, CNEP e CEPIM da CGU. Identificação EXCLUSIVAMENTE por CNPJ —
 * nunca por nome. A ausência de registros não equivale a certidão negativa.
 */
type Esquemas = components["schemas"];
export type ComprovanteSancoes = Esquemas["Comprovante"];
export type Sancao = Esquemas["SancaoOut"];
export type ConsultaSancoes = Esquemas["Consulta"];
export type ConsultaEnfileirada = Esquemas["Enfileirado"];

export const CHAVES_SANCOES = {
  comprovante: (cnpj: string) => ["fornecedores", "sancoes", cnpj] as const,
};

const segmento = (valor: string) => encodeURIComponent(valor);

export function urlComprovanteCsv(cnpj: string): string {
  return `/api/v1/fornecedores/${segmento(cnpj)}/sancoes.csv`;
}

/** `cnpj` já validado (14 dígitos com DV); null = nenhum CNPJ pesquisado. */
export function useComprovanteSancoes(cnpj: string | null) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_SANCOES.comprovante(cnpj ?? ""),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/fornecedores/{cnpj}/sancoes", { params: { path: { cnpj: cnpj ?? "" } } }),
      ),
    enabled: Boolean(cnpj),
    retry: repetir,
  });
}

/** Solicita nova consulta (fila do worker). Fonte CGU inativa → 409 `fonte_inativa`. */
export function useSolicitarConsultaSancoes() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cnpj: string) =>
      executar((c) =>
        c.POST("/api/v1/fornecedores/{cnpj}/sancoes/consultar", { params: { path: { cnpj } } }),
      ),
    onSettled: (_dados, _erro, cnpj) =>
      queryClient.invalidateQueries({ queryKey: CHAVES_SANCOES.comprovante(cnpj) }),
  });
}

// ------------------------------------------------------------------ rótulos

const SITUACAO_SANCAO: Record<string, { rotulo: string; variante: "erro" | "neutro" | "aviso" }> = {
  vigente: { rotulo: "Vigente", variante: "erro" },
  encerrada: { rotulo: "Encerrada", variante: "neutro" },
  "sem data de término informada": { rotulo: "Sem data de término informada", variante: "aviso" },
};

/** Situação calculada pela API no fuso de Brasília a partir da data de término da fonte. */
export function descreverSituacaoSancao(situacao: string): {
  rotulo: string;
  variante: "erro" | "neutro" | "aviso";
} {
  return SITUACAO_SANCAO[situacao] ?? { rotulo: situacao, variante: "neutro" };
}
