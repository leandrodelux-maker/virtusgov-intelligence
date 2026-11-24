"use client";

import type { components } from "@virtusgov/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { repetir } from "./consultas";
import { CHAVE_SESSAO, useExecutarAutenticado } from "./session";

/**
 * Códigos de recuperação do MFA (packages/contracts › /auth/mfa/codigos-recuperacao e
 * /auth/mfa/recuperar). Os códigos gerados ficam só no estado da mutação (gcTime 0): são
 * exibidos uma única vez e saem da memória ao sair da página; nada vai para o armazenamento
 * do navegador.
 */
export type StatusCodigosRecuperacao = components["schemas"]["CodigosRecuperacaoStatus"];
export type CodigosRecuperacao = components["schemas"]["CodigosRecuperacaoOut"];

// fora de CHAVES_PUBLICAS da sessão: é descartada ao entrar, sair ou trocar de organização
export const CHAVE_CODIGOS_RECUPERACAO = ["mfa", "codigos-recuperacao"] as const;

/** Quantos códigos restam (GET; só faz sentido com o MFA ativo). */
export function useStatusCodigosRecuperacao(habilitada: boolean) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVE_CODIGOS_RECUPERACAO,
    queryFn: () => executar((c) => c.GET("/api/v1/auth/mfa/codigos-recuperacao")),
    enabled: habilitada,
    retry: repetir,
  });
}

/** Gera 10 novos códigos (pede a senha atual; invalida os anteriores). */
export function useGerarCodigosRecuperacao() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (senhaAtual: string) =>
      executar((c) =>
        c.POST("/api/v1/auth/mfa/codigos-recuperacao", { body: { senha_atual: senhaAtual } }),
      ),
    gcTime: 0,
    onSuccess: (gerados) =>
      queryClient.setQueryData<StatusCodigosRecuperacao>(CHAVE_CODIGOS_RECUPERACAO, {
        restantes: gerados.codigos.length,
        gerados_em: gerados.gerados_em,
      }),
  });
}

/** Conclui o login com MFA pendente usando um código de recuperação (uso único). */
export function useRecuperarComCodigo() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (codigo: string) =>
      executar((c) => c.POST("/api/v1/auth/mfa/recuperar", { body: { codigo } })),
    onSuccess: (sessao) => {
      // um código foi consumido: a contagem é relida na tela de segurança
      queryClient.removeQueries({ queryKey: CHAVE_CODIGOS_RECUPERACAO });
      queryClient.setQueryData(CHAVE_SESSAO, sessao);
    },
  });
}
