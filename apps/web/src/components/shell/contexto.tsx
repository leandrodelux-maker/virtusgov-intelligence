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

function temPermissao(sessao: SessaoOut, codigo: string): boolean {
  return Boolean(sessao.organizacao_ativa) && sessao.permissoes.includes(codigo);
}

/**
 * Enviar arquivos e mapear colunas nas importações: a API exige `buscas.gerenciar` (mesma
 * permissão de escrita de dados); leitores não enviam. A regra final é do servidor (403).
 */
export function podeEnviarImportacoes(sessao: SessaoOut): boolean {
  return temPermissao(sessao, "buscas.gerenciar");
}

/** Aprovar ou rejeitar lotes: a API exige `membros.gerenciar` (administração da organização). */
export function podeRevisarImportacoes(sessao: SessaoOut): boolean {
  return temPermissao(sessao, "membros.gerenciar");
}

/** Criar assinaturas de alertas: a API exige `alertas.receber`. */
export function podeAssinarAlertas(sessao: SessaoOut): boolean {
  return temPermissao(sessao, "alertas.receber");
}

/** Quem tem `auditoria.ler` vê o registro de entregas de toda a organização (RLS); os demais, só o próprio. */
export function veEntregasDaOrganizacao(sessao: SessaoOut): boolean {
  return temPermissao(sessao, "auditoria.ler");
}

// ------------------------------------------------------------------ assistente IA (etapa 12)

/** Fazer perguntas ao assistente: `ia.usar` (o papel leitor não tem). */
export function podeUsarIA(sessao: SessaoOut): boolean {
  return temPermissao(sessao, "ia.usar");
}

/** Habilitar a IA, aceitar a política e definir o orçamento: `ia.configurar` (admin da organização). */
export function podeConfigurarIA(sessao: SessaoOut): boolean {
  return temPermissao(sessao, "ia.configurar");
}

/** Registrar a revisão humana de respostas: `ia.revisar`. */
export function podeRevisarIA(sessao: SessaoOut): boolean {
  return temPermissao(sessao, "ia.revisar");
}

/** Indexar documentos pendentes para o assistente: a API exige `buscas.gerenciar`. */
export function podeIndexarDocumentos(sessao: SessaoOut): boolean {
  return temPermissao(sessao, "buscas.gerenciar");
}

// ------------------------------------------------------------------ conta e portal (etapa 14)

/** Marca, faturas, exportação e encerramento: `organizacao.administrar` (admin da organização). */
export function podeAdministrarOrganizacao(sessao: SessaoOut): boolean {
  return temPermissao(sessao, "organizacao.administrar");
}

/** Preparar rascunhos e enviá-los à revisão: `portal.publicar`. */
export function podePrepararPublicacao(sessao: SessaoOut): boolean {
  return temPermissao(sessao, "portal.publicar");
}

/** Aprovar, rejeitar e retirar publicações: `portal.aprovar` (e não ter preparado a publicação). */
export function podeAprovarPublicacao(sessao: SessaoOut): boolean {
  return temPermissao(sessao, "portal.aprovar");
}

/** Administração da plataforma (global): só o administrador da plataforma. */
export function ehAdminPlataforma(sessao: SessaoOut): boolean {
  return sessao.usuario.admin_plataforma;
}
