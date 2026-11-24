"use client";

import type { components } from "@virtusgov/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, executar } from "./api";
import { repetir } from "./consultas";
import { enviarBinario } from "./envio-binario";
import type { CorpoMarca, CorpoSolicitacao } from "./regras-saas";
import { useExecutarAutenticado, useRequisicaoAutenticada } from "./session";

/**
 * Conta da organização, publicações do portal, portal público e solicitação de acesso
 * (packages/contracts › /organizacao, /publicacoes, /publico, /onboarding). Faturas, marca,
 * exportação e encerramento exigem `organizacao.administrar` no servidor; publicar exige
 * `portal.publicar`; aprovar/rejeitar/retirar, `portal.aprovar` e outra pessoa que não a autora.
 */
type Esquemas = components["schemas"];
export type Assinatura = Esquemas["Assinatura"];
export type PlanoComercial = Esquemas["PlanoComercial"];
export type Fatura = Esquemas["Fatura"];
export type Marca = Esquemas["Marca"];
export type EtapaImplantacao = Esquemas["EtapaImplantacao"];
export type Encerramento = Esquemas["EncerramentoOut"];
export type Publicacao = Esquemas["Publicacao"];
export type PortalOrganizacao = Esquemas["PortalOrganizacao"];
export type PublicacaoPublica = Esquemas["PublicacaoPublica"];

export const URL_EXPORTACAO = "/api/v1/organizacao/exportacao";

/** Logo pública (mesma origem, compatível com a CSP `img-src 'self'`). */
export function urlLogoPublica(slug: string): string {
  return `/api/v1/publico/${encodeURIComponent(slug)}/logo`;
}

export const CHAVES_CONTA = {
  assinatura: ["organizacao", "assinatura"] as const,
  faturas: ["organizacao", "faturas"] as const,
  marca: ["organizacao", "marca"] as const,
  implantacao: ["organizacao", "implantacao"] as const,
  publicacoes: ["publicacoes"] as const,
  // dado público (sem sessão); como as demais chaves, é descartado ao entrar/sair
  portal: (slug: string) => ["publico", "portal", slug] as const,
};

// ------------------------------------------------------------------ conta

export function useAssinatura() {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_CONTA.assinatura,
    queryFn: () => executar((c) => c.GET("/api/v1/organizacao/assinatura")),
    retry: repetir,
  });
}

export function useFaturas(habilitada: boolean) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_CONTA.faturas,
    queryFn: () => executar((c) => c.GET("/api/v1/organizacao/faturas")),
    enabled: habilitada,
    retry: repetir,
  });
}

export function useMarca() {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_CONTA.marca,
    queryFn: () => executar((c) => c.GET("/api/v1/organizacao/marca")),
    retry: repetir,
  });
}

export function useSalvarMarca() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (corpo: CorpoMarca) => executar((c) => c.PUT("/api/v1/organizacao/marca", { body: corpo })),
    onSuccess: (marca) => {
      queryClient.setQueryData(CHAVES_CONTA.marca, marca);
      return queryClient.invalidateQueries({ queryKey: CHAVES_CONTA.implantacao });
    },
  });
}

/** Logo como CORPO BINÁRIO (PUT, application/octet-stream) com CSRF no cabeçalho. */
export function useEnviarLogo() {
  const requisitar = useRequisicaoAutenticada();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ arquivo, aoProgresso }: { arquivo: File; aoProgresso?: (fracao: number) => void }) =>
      requisitar((csrf) =>
        enviarBinario<Marca>("/api/v1/organizacao/marca/logo", arquivo, { csrf, aoProgresso, metodo: "PUT" }),
      ),
    onSuccess: (marca) => {
      queryClient.setQueryData(CHAVES_CONTA.marca, marca);
      return queryClient.invalidateQueries({ queryKey: CHAVES_CONTA.implantacao });
    },
  });
}

export function useImplantacao() {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_CONTA.implantacao,
    queryFn: () => executar((c) => c.GET("/api/v1/organizacao/implantacao")),
    retry: repetir,
  });
}

export function useSolicitarEncerramento() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (confirmacao: string) =>
      executar((c) => c.POST("/api/v1/organizacao/encerramento", { body: { confirmacao } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAVES_CONTA.assinatura }),
  });
}

// ------------------------------------------------------------------ publicações (gestão)

export function usePublicacoes() {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_CONTA.publicacoes,
    queryFn: () => executar((c) => c.GET("/api/v1/publicacoes")),
    retry: repetir,
  });
}

export function useCriarPublicacao() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (corpo: { dossie_id: string; titulo: string }) =>
      executar((c) => c.POST("/api/v1/publicacoes", { body: corpo })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAVES_CONTA.publicacoes }),
  });
}

export type AcaoPublicacao = "enviar" | "aprovar" | "rejeitar" | "retirar";

export function useAcaoPublicacao() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, acao, nota }: { id: string; acao: AcaoPublicacao; nota?: string | null }) => {
      const path = { publicacao_id: id };
      return executar((c) => {
        switch (acao) {
          case "enviar":
            return c.POST("/api/v1/publicacoes/{publicacao_id}/enviar", { params: { path } });
          case "aprovar":
            return c.POST("/api/v1/publicacoes/{publicacao_id}/aprovar", {
              params: { path },
              body: { nota: nota ?? null },
            });
          case "rejeitar":
            return c.POST("/api/v1/publicacoes/{publicacao_id}/rejeitar", {
              params: { path },
              body: { nota: nota ?? null },
            });
          case "retirar":
            return c.POST("/api/v1/publicacoes/{publicacao_id}/retirar", { params: { path } });
        }
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAVES_CONTA.publicacoes }),
  });
}

// ------------------------------------------------------------------ portal e onboarding (sem login)

/** Portal público (GET /publico/{slug}): rota sem sessão, pelo cliente público. */
export function usePortalPublico(slug: string, habilitada: boolean) {
  return useQuery({
    queryKey: CHAVES_CONTA.portal(slug),
    queryFn: () => executar(api.GET("/api/v1/publico/{slug}", { params: { path: { slug } } })),
    enabled: habilitada,
    retry: repetir,
  });
}

/** Solicitação de acesso institucional (POST /onboarding/solicitacoes, sem login; 202). */
export function useSolicitarAcesso() {
  return useMutation({
    mutationFn: (corpo: CorpoSolicitacao) =>
      executar(api.POST("/api/v1/onboarding/solicitacoes", { body: corpo })),
    // dados de contato ficam só nesta mutação e saem da memória ao desmontar a página
    gcTime: 0,
  });
}
