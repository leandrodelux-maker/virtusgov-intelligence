"use client";

import type { components } from "@virtusgov/contracts";
import { useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";

import { repetir } from "./consultas";
import type { CorpoFatura, CorpoPlano, SituacaoCobranca } from "./regras-saas";
import { useExecutarAutenticado } from "./session";

/**
 * Administração da plataforma (packages/contracts › /admin): só para o administrador global
 * (o servidor exige `admin_plataforma` com MFA). Toda ação sobre uma organização é auditada
 * na trilha dela; nenhuma tela desta área apaga dados.
 */
type Esquemas = components["schemas"];
export type OrganizacaoAdmin = Esquemas["OrganizacaoOut"];
export type AssinaturaAdmin = Esquemas["Assinatura"];
export type PlanoAdmin = Esquemas["PlanoComercial"];
export type FaturaAdmin = Esquemas["Fatura"];
export type SolicitacaoAcesso = Esquemas["SolicitacaoOut"];
export type MetricasOperacao = Esquemas["MetricasOperacao"];
export type EncerramentoAdmin = Esquemas["EncerramentoOut"];
export type UsuarioPlataforma = Esquemas["UsuarioPlataformaOut"];

/** Página da listagem de usuários (a API aceita 1–200; cursor `apos` = último e-mail recebido). */
export const PAGINA_USUARIOS = 50;

/** Padrão do contrato para DecisaoSolicitacaoIn.plano. */
export const PLANO_PADRAO = "piloto";

export const CHAVES_PLATAFORMA = {
  planos: ["admin", "planos"] as const,
  organizacoes: ["admin", "organizacoes"] as const,
  assinatura: (id: string) => ["admin", "assinatura", id] as const,
  solicitacoes: ["admin", "solicitacoes"] as const,
  operacao: ["admin", "operacao"] as const,
  faturas: (id: string) => ["admin", "faturas", id] as const,
  usuarios: (busca: string) => ["admin", "usuarios", busca] as const,
};

export function usePlanosAdmin(habilitada = true) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_PLATAFORMA.planos,
    queryFn: () => executar((c) => c.GET("/api/v1/admin/planos")),
    enabled: habilitada,
    retry: repetir,
  });
}

export function useSalvarPlano() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (corpo: CorpoPlano) =>
      executar((c) =>
        c.PUT("/api/v1/admin/planos/{codigo}", { params: { path: { codigo: corpo.codigo } }, body: corpo }),
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: CHAVES_PLATAFORMA.planos }),
        // limites e "acima do limite" de cada organização dependem do plano
        queryClient.invalidateQueries({ queryKey: ["admin", "assinatura"] }),
      ]),
  });
}

export function useOrganizacoesAdmin() {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_PLATAFORMA.organizacoes,
    queryFn: () => executar((c) => c.GET("/api/v1/admin/organizacoes")),
    retry: repetir,
  });
}

/**
 * Plano e uso de cada organização listada. O contrato não traz plano/uso na listagem, então há
 * uma consulta por organização (GET /admin/organizacoes/{id}/assinatura) — limitação registrada.
 */
export function useAssinaturasAdmin(ids: string[]) {
  const executar = useExecutarAutenticado();
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: CHAVES_PLATAFORMA.assinatura(id),
      queryFn: () =>
        executar((c) =>
          c.GET("/api/v1/admin/organizacoes/{organizacao_id}/assinatura", {
            params: { path: { organizacao_id: id } },
          }),
        ),
      retry: repetir,
    })),
  });
}

function useAtualizarAssinatura() {
  const queryClient = useQueryClient();
  return (assinatura: AssinaturaAdmin) => {
    queryClient.setQueryData(CHAVES_PLATAFORMA.assinatura(assinatura.organizacao_id), assinatura);
    return queryClient.invalidateQueries({ queryKey: CHAVES_PLATAFORMA.organizacoes });
  };
}

export function useMudarPlano() {
  const executar = useExecutarAutenticado();
  const atualizar = useAtualizarAssinatura();
  return useMutation({
    mutationFn: ({
      organizacaoId,
      plano,
      motivo,
      situacaoCobranca,
    }: {
      organizacaoId: string;
      plano: string;
      motivo: string;
      situacaoCobranca: SituacaoCobranca | null;
    }) =>
      executar((c) =>
        c.PUT("/api/v1/admin/organizacoes/{organizacao_id}/plano", {
          params: { path: { organizacao_id: organizacaoId } },
          body: { plano, motivo, situacao_cobranca: situacaoCobranca },
        }),
      ),
    onSuccess: atualizar,
  });
}

export function useStatusOrganizacao() {
  const executar = useExecutarAutenticado();
  const atualizar = useAtualizarAssinatura();
  return useMutation({
    mutationFn: ({
      organizacaoId,
      status,
      motivo,
    }: {
      organizacaoId: string;
      status: "ativa" | "suspensa";
      motivo: string;
    }) =>
      executar((c) =>
        c.PUT("/api/v1/admin/organizacoes/{organizacao_id}/status", {
          params: { path: { organizacao_id: organizacaoId } },
          body: { status, motivo },
        }),
      ),
    onSuccess: atualizar,
  });
}

/** Faturas de uma organização (GET /admin/organizacoes/{id}/faturas; até 120, mais recentes primeiro). */
export function useFaturasOrganizacaoAdmin(organizacaoId: string) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_PLATAFORMA.faturas(organizacaoId),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/admin/organizacoes/{organizacao_id}/faturas", {
          params: { path: { organizacao_id: organizacaoId } },
        }),
      ),
    retry: repetir,
  });
}

export function useLancarFatura() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ organizacaoId, corpo }: { organizacaoId: string; corpo: CorpoFatura }) =>
      executar((c) =>
        c.POST("/api/v1/admin/organizacoes/{organizacao_id}/faturas", {
          params: { path: { organizacao_id: organizacaoId } },
          body: corpo,
        }),
      ),
    onSuccess: (_fatura, { organizacaoId }) =>
      queryClient.invalidateQueries({ queryKey: CHAVES_PLATAFORMA.faturas(organizacaoId) }),
  });
}

export function useBaixarFatura() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      faturaId,
      status,
      referencia,
    }: {
      faturaId: string;
      status: "paga" | "cancelada";
      referencia: string | null;
    }) =>
      executar((c) =>
        c.PATCH("/api/v1/admin/faturas/{fatura_id}", {
          params: { path: { fatura_id: faturaId } },
          body: { status, referencia_pagamento: referencia },
        }),
      ),
    onSuccess: (fatura) =>
      queryClient.invalidateQueries({ queryKey: CHAVES_PLATAFORMA.faturas(fatura.organizacao_id) }),
  });
}

export function useEncerrarOrganizacao() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (organizacaoId: string) =>
      executar((c) =>
        c.POST("/api/v1/admin/organizacoes/{organizacao_id}/encerramento", {
          params: { path: { organizacao_id: organizacaoId } },
        }),
      ),
    onSuccess: (_resultado, organizacaoId) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: CHAVES_PLATAFORMA.assinatura(organizacaoId) }),
        queryClient.invalidateQueries({ queryKey: CHAVES_PLATAFORMA.organizacoes }),
      ]),
  });
}

export function useSolicitacoesAcesso(habilitada = true) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_PLATAFORMA.solicitacoes,
    queryFn: () => executar((c) => c.GET("/api/v1/admin/solicitacoes")),
    enabled: habilitada,
    retry: repetir,
  });
}

export function useDecidirSolicitacao() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      decisao,
      nota,
      slug,
      plano,
    }: {
      id: string;
      decisao: "aprovar" | "rejeitar";
      nota: string | null;
      slug?: string;
      plano?: string;
    }) =>
      executar((c) =>
        c.POST("/api/v1/admin/solicitacoes/{solicitacao_id}/decisao", {
          params: { path: { solicitacao_id: id } },
          // `plano` é obrigatório no contrato (padrão "piloto"); o servidor só o usa ao aprovar
          body: { decisao, nota, slug: decisao === "aprovar" ? (slug ?? null) : null, plano: plano || PLANO_PADRAO },
        }),
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: CHAVES_PLATAFORMA.solicitacoes }),
        queryClient.invalidateQueries({ queryKey: CHAVES_PLATAFORMA.organizacoes }),
      ]),
  });
}

export function useMetricasOperacao(habilitada = true) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_PLATAFORMA.operacao,
    queryFn: () => executar((c) => c.GET("/api/v1/admin/operacao")),
    enabled: habilitada,
    retry: repetir,
  });
}

// ------------------------------------------------------------------ usuários da plataforma

/**
 * Usuários da plataforma (GET /admin/usuarios), ordenados por e-mail. Paginação por cursor:
 * a próxima página pede `apos` = último e-mail recebido; página incompleta = fim da lista.
 * `busca` (2 a 120 caracteres) procura no e-mail e no nome.
 */
export function useUsuariosPlataforma(busca: string) {
  const executar = useExecutarAutenticado();
  return useInfiniteQuery({
    queryKey: CHAVES_PLATAFORMA.usuarios(busca),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      executar((c) =>
        c.GET("/api/v1/admin/usuarios", {
          params: { query: { busca: busca || undefined, apos: pageParam ?? undefined, limite: PAGINA_USUARIOS } },
        }),
      ),
    getNextPageParam: (pagina) => (pagina.length < PAGINA_USUARIOS ? undefined : (pagina.at(-1)?.email ?? undefined)),
    retry: repetir,
  });
}

/** Bloquear/reativar (PATCH /admin/usuarios/{id}/status; o servidor recusa o próprio usuário). */
export function useStatusUsuario() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ usuarioId, status }: { usuarioId: string; status: "ativo" | "bloqueado" }) =>
      executar((c) =>
        c.PATCH("/api/v1/admin/usuarios/{usuario_id}/status", {
          params: { path: { usuario_id: usuarioId } },
          body: { status },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "usuarios"] }),
  });
}

/** Redefinir o MFA de um usuário (POST /admin/usuarios/{id}/mfa/redefinir). */
export function useRedefinirMfaUsuario() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (usuarioId: string) =>
      executar((c) =>
        c.POST("/api/v1/admin/usuarios/{usuario_id}/mfa/redefinir", {
          params: { path: { usuario_id: usuarioId } },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "usuarios"] }),
  });
}
