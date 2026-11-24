"use client";

import { createContext, useContext } from "react";

import type { SessaoOut } from "@/lib/api";

/** Sessão já validada pelo shell (MFA concluído e organização definida, quando aplicável). */
export const ContextoSessaoAtiva = createContext<SessaoOut | null>(null);

export function useSessaoAtiva(): SessaoOut {
  const sessao = useContext(ContextoSessaoAtiva);
  if (!sessao) throw new Error("useSessaoAtiva deve ser usado dentro do shell autenticado.");
  return sessao;
}

/** O usuário pode criar/alterar/remover buscas salvas na organização ativa? */
export function podeGerenciarBuscas(sessao: SessaoOut): boolean {
  return Boolean(sessao.organizacao_ativa) && sessao.permissoes.includes("buscas.gerenciar");
}

/**
 * O usuário pode registrar dados nos dossiês (documentos, versões, plano, revisões, lançamentos
 * e conciliações)? A API exige a mesma permissão de escrita de dados (`buscas.gerenciar`);
 * o papel `leitor` só consulta. A regra final é do servidor (403).
 */
export function podeEditarDossies(sessao: SessaoOut): boolean {
  return podeGerenciarBuscas(sessao);
}
