"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import {
  api,
  criarClienteAutenticado,
  ErroApi,
  executar,
  type ClienteApi,
  type RespostaOpenApi,
  type SessaoOut,
} from "./api";
import { useConvitePendente } from "./convite-pendente";

/**
 * Sessão do usuário sobre GET /api/v1/sessao (cookie HttpOnly definido pela API).
 * O cache do TanStack Query é a única fonte do csrf_token: fica só em memória.
 * Valor em cache: SessaoOut (autenticado) | null (sem sessão — 401).
 */
export const CHAVE_SESSAO = ["sessao"] as const;
const CHAVES_PUBLICAS = new Set<unknown>(["sessao", "saude"]);

async function buscarSessao(): Promise<SessaoOut | null> {
  try {
    return await executar(api.GET("/api/v1/sessao"));
  } catch (erro) {
    if (erro instanceof ErroApi && erro.status === 401) return null;
    throw erro;
  }
}

/** Remove dados de organização/usuário do cache (login, logout, troca de organização). */
function limparDadosPrivados(queryClient: QueryClient) {
  queryClient.removeQueries({ predicate: (q) => !CHAVES_PUBLICAS.has(q.queryKey[0]) });
}

type ExecutarAutenticado = <T>(
  chamada: (cliente: ClienteApi) => Promise<RespostaOpenApi<T>>,
) => Promise<T>;

/** Tratamento comum de sessão: 401 encerra a sessão no cache; CSRF desatualizado tenta uma vez. */
async function comTratamentoDeSessao<T>(
  queryClient: QueryClient,
  tentar: () => Promise<T>,
): Promise<T> {
  try {
    return await tentar();
  } catch (erro) {
    if (!(erro instanceof ErroApi)) throw erro;
    if (erro.status === 401) {
      // sessão expirada/revogada: os guardas de rota levam para /entrar
      queryClient.setQueryData(CHAVE_SESSAO, null);
    } else if (erro.codigo === "csrf_invalido") {
      // token desatualizado (ex.: sessão trocada em outra aba): relê a sessão e tenta uma vez
      const sessao = await queryClient.fetchQuery({
        queryKey: CHAVE_SESSAO,
        queryFn: buscarSessao,
        staleTime: 0,
      });
      if (sessao) return tentar();
    }
    throw erro;
  }
}

function criarExecutor(queryClient: QueryClient, cliente: ClienteApi): ExecutarAutenticado {
  return function executarAutenticado<T>(
    chamada: (c: ClienteApi) => Promise<RespostaOpenApi<T>>,
  ): Promise<T> {
    return comTratamentoDeSessao(queryClient, () => executar(chamada(cliente)));
  };
}

interface ContextoSessao {
  executarAutenticado: ExecutarAutenticado;
}

const Contexto = createContext<ContextoSessao | null>(null);

export function SessaoProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [valor] = useState<ContextoSessao>(() => {
    const cliente = criarClienteAutenticado(
      () => queryClient.getQueryData<SessaoOut | null>(CHAVE_SESSAO)?.csrf_token,
    );
    return { executarAutenticado: criarExecutor(queryClient, cliente) };
  });
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

function useContextoSessao(): ContextoSessao {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error("useSessao deve ser usado dentro de <SessaoProvider>.");
  return contexto;
}

/** Requisições autenticadas (com X-CSRF-Token e tratamento de 401/CSRF). */
export function useExecutarAutenticado(): ExecutarAutenticado {
  return useContextoSessao().executarAutenticado;
}

/**
 * Requisições que não passam pelo openapi-fetch (ex.: envio de arquivo por XHR, para exibir o
 * progresso), com o mesmo tratamento de 401 e de CSRF desatualizado. `tentar` recebe o token
 * CSRF atual (lido do cache em memória a cada tentativa) e deve lançar ErroApi em falhas.
 */
export function useRequisicaoAutenticada() {
  const queryClient = useQueryClient();
  return useCallback(
    <T,>(tentar: (csrf: string | undefined) => Promise<T>): Promise<T> =>
      comTratamentoDeSessao(queryClient, () =>
        tentar(queryClient.getQueryData<SessaoOut | null>(CHAVE_SESSAO)?.csrf_token ?? undefined),
      ),
    [queryClient],
  );
}

export function useSessao() {
  const consulta = useQuery({
    queryKey: CHAVE_SESSAO,
    queryFn: buscarSessao,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    // não insiste em 4xx; tenta de novo em falha de rede/5xx
    retry: (falhas, erro) =>
      falhas < 2 && !(erro instanceof ErroApi && erro.status > 0 && erro.status < 500),
  });
  return {
    /** undefined = ainda carregando (ou falhou sem dado); null = sem sessão. */
    sessao: consulta.data,
    resolvida: consulta.data !== undefined,
    erro: consulta.data === undefined && consulta.isError ? consulta.error : null,
    recarregando: consulta.isFetching,
    recarregar: consulta.refetch,
    csrf: consulta.data?.csrf_token ?? null,
  };
}

export function useEntrar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dados: { email: string; senha: string }) =>
      executar(api.POST("/api/v1/auth/login", { body: dados })),
    onSuccess: (sessao) => {
      limparDadosPrivados(queryClient);
      queryClient.setQueryData(CHAVE_SESSAO, sessao);
    },
  });
}

export function useSair() {
  const queryClient = useQueryClient();
  const executarAutenticado = useExecutarAutenticado();
  return useMutation({
    mutationFn: async () => {
      try {
        await executarAutenticado((c) => c.POST("/api/v1/auth/logout"));
      } catch (erro) {
        // sessão já inválida no servidor: para o usuário, o efeito é o mesmo
        if (erro instanceof ErroApi && erro.status === 401) return;
        throw erro;
      }
    },
    onSuccess: () => {
      limparDadosPrivados(queryClient);
      queryClient.setQueryData(CHAVE_SESSAO, null);
    },
  });
}

export function useTrocarOrganizacao() {
  const queryClient = useQueryClient();
  const executarAutenticado = useExecutarAutenticado();
  return useMutation({
    mutationFn: (organizacaoId: string) =>
      executarAutenticado((c) =>
        c.POST("/api/v1/sessao/organizacao", { body: { organizacao_id: organizacaoId } }),
      ),
    onSuccess: (sessao) => {
      limparDadosPrivados(queryClient);
      queryClient.setQueryData(CHAVE_SESSAO, sessao);
    },
  });
}

export function useVerificarMfa() {
  const queryClient = useQueryClient();
  const executarAutenticado = useExecutarAutenticado();
  return useMutation({
    mutationFn: (codigo: string) =>
      executarAutenticado((c) => c.POST("/api/v1/auth/mfa/verificar", { body: { codigo } })),
    onSuccess: (sessao) => queryClient.setQueryData(CHAVE_SESSAO, sessao),
  });
}

export function useConfigurarMfa() {
  const executarAutenticado = useExecutarAutenticado();
  return useMutation({
    mutationFn: () => executarAutenticado((c) => c.POST("/api/v1/auth/mfa/configurar")),
    // o segredo fica só no estado desta mutação e sai da memória ao desmontar a página
    gcTime: 0,
  });
}

export function useAtivarMfa() {
  const queryClient = useQueryClient();
  const executarAutenticado = useExecutarAutenticado();
  return useMutation({
    mutationFn: (codigo: string) =>
      executarAutenticado((c) => c.POST("/api/v1/auth/mfa/ativar", { body: { codigo } })),
    onSuccess: (sessao) => queryClient.setQueryData(CHAVE_SESSAO, sessao),
  });
}

/** Aceite de convite (rota pública; se houver sessão, o cookie identifica a conta). */
export function useAceitarConvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dados: { token: string; nome?: string; senha?: string }) =>
      executar(api.POST("/api/v1/convites/aceitar", { body: dados })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAVE_SESSAO }),
  });
}

/** Navega (replace) quando `alvo` é definido. Usado pelos guardas de rota. */
export function useRedirecionar(alvo: string | null) {
  const router = useRouter();
  useEffect(() => {
    if (alvo) router.replace(alvo);
  }, [alvo, router]);
}

/** Regra de acesso de uma página: devolve a rota para onde redirecionar, ou null. */
export type RegraDeAcesso = (sessao: SessaoOut | null, convitePendente: boolean) => string | null;

/**
 * Guarda de rota no cliente. `sessao` só é entregue quando a regra permite exibir a página;
 * enquanto carrega ou redireciona, a página deve mostrar um estado de carregamento.
 */
export function useGuarda(regra: RegraDeAcesso) {
  const { sessao, resolvida, erro, recarregar, recarregando } = useSessao();
  const convitePendente = useConvitePendente();
  const alvo = resolvida ? regra(sessao ?? null, convitePendente) : null;
  useRedirecionar(alvo);
  return {
    sessao: resolvida && !alvo ? (sessao ?? null) : null,
    erro,
    recarregar,
    recarregando,
    convitePendente,
  };
}
