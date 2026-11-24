"use client";

import type { components } from "@virtusgov/contracts";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { ErroApi } from "./api";
import type { FiltrosEmendas } from "./filtros-emendas";
import { useExecutarAutenticado } from "./session";

/**
 * Consultas da área autenticada sobre o contrato OpenAPI (packages/contracts). Todas passam pelo
 * executor autenticado (CSRF em mutações, 401 → sessão encerrada). As chaves não incluem a
 * organização porque o cache privado é descartado ao trocar de organização ou sair.
 */
type Esquemas = components["schemas"];
export type VisaoGeral = Esquemas["VisaoGeral"];
export type EmendaResumo = Esquemas["EmendaResumo"];
export type EmendaDetalhe = Esquemas["EmendaDetalhe"];
export type DocumentoFinanceiro = Esquemas["DocumentoOut"];
export type ValoresPorFase = Esquemas["ValoresPorFase"];
export type Municipio = Esquemas["MunicipioOut"];
export type Integracao = Esquemas["IntegracaoOut"];
export type Execucao = Esquemas["ExecucaoOut"];
export type BuscaSalva = Esquemas["BuscaOut"];
export type Sincronizacao = Esquemas["SincronizacaoOut"];
export type ProvenienciaEmenda = Esquemas["virtusgov__api__routes__emendas__Proveniencia"];
export type ProvenienciaDados = Esquemas["virtusgov__api__routes__dados__Proveniencia"];

/** Código da fonte CGU no catálogo (public_data.sources). */
export const FONTE_CGU = "cgu.api";
export const FONTE_IBGE = "ibge.localidades";
export const MODULO_EMENDAS = "emendas";
export const TAMANHO_PAGINA_EMENDAS = 50;
export const LIMITE_MUNICIPIOS = 100;

/** Não insiste em erros 4xx (inclusive 404/422); tenta de novo uma vez em rede/5xx. */
function repetir(falhas: number, erro: unknown): boolean {
  if (erro instanceof ErroApi && erro.status >= 400 && erro.status < 500) return false;
  return falhas < 1;
}

export const CHAVES = {
  visaoGeral: ["visao-geral"] as const,
  integracoes: ["integracoes"] as const,
  execucoes: (codigo: string) => ["integracoes", codigo, "execucoes"] as const,
  emendas: (filtros: FiltrosEmendas) => ["emendas", "lista", filtros] as const,
  emenda: (id: string) => ["emendas", "detalhe", id] as const,
  municipios: (busca: string, uf: string) => ["municipios", "lista", busca, uf] as const,
  municipio: (codigo: string) => ["municipios", "detalhe", codigo] as const,
  buscas: (modulo: string) => ["buscas-salvas", modulo] as const,
};

export function useVisaoGeral() {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES.visaoGeral,
    queryFn: () => executar((c) => c.GET("/api/v1/visao-geral")),
    retry: repetir,
  });
}

export function useIntegracoes() {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES.integracoes,
    queryFn: () => executar((c) => c.GET("/api/v1/integracoes")),
    retry: repetir,
  });
}

export function useExecucoes(codigo: string | null) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES.execucoes(codigo ?? ""),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/integracoes/{codigo}/execucoes", {
          params: { path: { codigo: codigo ?? "" }, query: { limit: 20 } },
        }),
      ),
    enabled: Boolean(codigo),
    retry: repetir,
  });
}

export function useSincronizar() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ codigo, ano }: { codigo: string; ano?: number }) =>
      executar((c) =>
        c.POST("/api/v1/integracoes/{codigo}/sincronizar", {
          params: { path: { codigo } },
          body: ano === undefined ? {} : { ano },
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: CHAVES.integracoes }),
  });
}

export function useEmendas(filtros: FiltrosEmendas) {
  const executar = useExecutarAutenticado();
  return useInfiniteQuery({
    queryKey: CHAVES.emendas(filtros),
    queryFn: ({ pageParam }) =>
      executar((c) =>
        c.GET("/api/v1/emendas", {
          params: {
            query: { ...filtros, limit: TAMANHO_PAGINA_EMENDAS, cursor: pageParam ?? undefined },
          },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (pagina) => pagina.next_cursor,
    retry: repetir,
  });
}

export function useEmenda(id: string) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES.emenda(id),
    queryFn: () =>
      executar((c) => c.GET("/api/v1/emendas/{emenda_id}", { params: { path: { emenda_id: id } } })),
    retry: repetir,
  });
}

/** Busca de municípios (nome com ao menos 2 letras e/ou UF), limitada pela API a 200. */
export function useMunicipios(
  busca: string,
  uf: string,
  { limite = LIMITE_MUNICIPIOS, habilitada = true }: { limite?: number; habilitada?: boolean } = {},
) {
  const executar = useExecutarAutenticado();
  // a API exige ao menos 2 caracteres; abaixo disso a lista não é filtrada por nome
  const termo = busca.trim().length >= 2 ? busca.trim() : "";
  return useQuery({
    queryKey: [...CHAVES.municipios(termo, uf), limite],
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/municipios", {
          params: { query: { busca: termo || undefined, uf: uf || undefined, limit: limite } },
        }),
      ),
    enabled: habilitada,
    placeholderData: keepPreviousData,
    retry: repetir,
  });
}

export function useMunicipio(codigo: string) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES.municipio(codigo),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/municipios/{codigo_ibge}", { params: { path: { codigo_ibge: codigo } } }),
      ),
    retry: repetir,
  });
}

export function useBuscasSalvas(modulo: string, habilitada = true) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES.buscas(modulo),
    queryFn: () => executar((c) => c.GET("/api/v1/buscas-salvas", { params: { query: { modulo } } })),
    enabled: habilitada,
    retry: repetir,
  });
}

export function useSalvarBusca(modulo: string) {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ nome, filtros }: { nome: string; filtros: Record<string, unknown> }) =>
      executar((c) => c.POST("/api/v1/buscas-salvas", { body: { nome, modulo, filtros } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAVES.buscas(modulo) }),
  });
}

export function useAtualizarBusca(modulo: string) {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, filtros }: { id: string; filtros: Record<string, unknown> }) =>
      executar((c) =>
        c.PATCH("/api/v1/buscas-salvas/{busca_id}", {
          params: { path: { busca_id: id } },
          body: { filtros },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAVES.buscas(modulo) }),
  });
}

export function useRemoverBusca(modulo: string) {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      executar((c) =>
        c.DELETE("/api/v1/buscas-salvas/{busca_id}", { params: { path: { busca_id: id } } }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAVES.buscas(modulo) }),
  });
}

// ------------------------------------------------------------------ rótulos do catálogo

const STATUS_FONTE: Record<string, string> = {
  ativo: "Ativa",
  nao_verificado: "Não verificada",
  desativado: "Desativada",
};

export function rotuloStatusFonte(status: string): string {
  return STATUS_FONTE[status] ?? status;
}

const AUTENTICACAO: Record<string, string> = {
  nenhuma: "Sem autenticação",
  chave_api: "Chave de API",
  a_confirmar: "A confirmar",
  importacao_manual: "Importação manual",
};

export function rotuloAutenticacao(valor: string): string {
  return AUTENTICACAO[valor] ?? valor;
}

const STATUS_EXECUCAO: Record<string, string> = {
  em_execucao: "Em execução",
  sucesso: "Sucesso",
  falha: "Falha",
  parcial: "Parcial",
};

export function rotuloStatusExecucao(status: string): string {
  return STATUS_EXECUCAO[status] ?? status;
}
