"use client";

import type { components } from "@virtusgov/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { repetir, TAMANHO_PAGINA_EMENDAS } from "./consultas";
import { enviarBinario } from "./envio-binario";
import { useExecutarAutenticado, useRequisicaoAutenticada } from "./session";

/**
 * Dossiês digitais de recursos (packages/contracts › /api/v1/dossies). Processo documental
 * PRIVADO da organização ativa: documentos versionados (SHA-256), plano de trabalho, matriz de
 * elegibilidade, lançamentos locais e conciliação manual, com relatório de ressalvas.
 *
 * Nenhuma tela autoriza despesa. Pagamento federal, créditos conciliados e lançamentos locais
 * são grandezas distintas: nunca somadas e nunca usadas para inferir saldo.
 */
type Esquemas = components["schemas"];
export type Dossie = Esquemas["DossieOut"];
export type RelatorioDossie = Esquemas["Relatorio"];
export type DocumentoDossie = Esquemas["DocumentoDossieOut"];
export type VersaoDocumento = Esquemas["VersaoOut"];
export type ItemMatriz = Esquemas["ItemMatriz"];
export type ValoresDossie = Esquemas["Valores"];
export type NovoDossie = Esquemas["DossieIn"];
export type NovoDocumento = Esquemas["DocumentoIn"];
export type TipoDocumento = NovoDocumento["tipo"];
export type PlanoTrabalho = Esquemas["PlanoIn"];
export type StatusAprovacao = NonNullable<PlanoTrabalho["status_aprovacao"]>;
export type NovaMeta = Esquemas["MetaIn"];
export type NovoItemDespesa = Esquemas["ItemIn"];
export type RevisaoElegibilidade = Esquemas["ElegibilidadeIn"];
export type StatusElegibilidade = RevisaoElegibilidade["status"];
export type NovoLancamento = Esquemas["LancamentoIn"];
export type NovaConciliacao = Esquemas["ConciliacaoIn"];
export type Criado = Esquemas["Criado"];

export const CHAVES_DOSSIES = {
  lista: ["dossies", "lista"] as const,
  detalhe: (id: string) => ["dossies", "detalhe", id] as const,
  emendasDoFavorecido: (cnpj: string, ano: number | null) =>
    ["dossies", "emendas-do-favorecido", cnpj, ano] as const,
};

// ------------------------------------------------------------------ rótulos

export const TIPOS_DOCUMENTO: readonly { valor: TipoDocumento; rotulo: string }[] = [
  { valor: "proposta", rotulo: "Proposta" },
  { valor: "plano_trabalho", rotulo: "Plano de trabalho" },
  { valor: "parecer", rotulo: "Parecer" },
  { valor: "portaria", rotulo: "Portaria" },
  { valor: "cib", rotulo: "CIB (Comissão Intergestores Bipartite)" },
  { valor: "extrato_bancario", rotulo: "Extrato bancário" },
  { valor: "comprovante", rotulo: "Comprovante" },
  { valor: "contrato", rotulo: "Contrato" },
  { valor: "relatorio", rotulo: "Relatório" },
  { valor: "norma", rotulo: "Norma" },
  { valor: "outro", rotulo: "Outro" },
];

export function rotuloTipoDocumento(tipo: string): string {
  return TIPOS_DOCUMENTO.find((t) => t.valor === tipo)?.rotulo ?? tipo;
}

const STATUS_DOSSIE: Record<string, string> = {
  aberto: "Aberto",
  em_revisao: "Em revisão",
  concluido: "Concluído",
  arquivado: "Arquivado",
};

export function rotuloStatusDossie(status: string): string {
  return STATUS_DOSSIE[status] ?? status;
}

/** Status de aprovação do plano (PlanoIn) + "nao_registrado" (Relatorio.plano_status). */
export const STATUS_PLANO: Record<string, { rotulo: string; descricao: string }> = {
  nao_registrado: {
    rotulo: "Plano não registrado",
    descricao: "Objeto, metas e elementos de despesa ainda não foram registrados no dossiê.",
  },
  nao_informado: {
    rotulo: "Aprovação não informada",
    descricao: "O plano foi registrado, mas o status de aprovação não foi informado.",
  },
  em_elaboracao: { rotulo: "Em elaboração", descricao: "O plano ainda está sendo elaborado." },
  submetido: {
    rotulo: "Submetido",
    descricao: "O plano foi submetido e aguarda análise; não há aprovação comprovada.",
  },
  aprovado: {
    rotulo: "Aprovado (com evidência)",
    descricao: "Aprovação registrada com documento de evidência anexado ao dossiê.",
  },
  rejeitado: { rotulo: "Rejeitado", descricao: "O plano foi rejeitado na análise." },
};

export const OPCOES_STATUS_APROVACAO: readonly StatusAprovacao[] = [
  "nao_informado",
  "em_elaboracao",
  "submetido",
  "aprovado",
  "rejeitado",
];

export function rotuloStatusPlano(status: string): string {
  return STATUS_PLANO[status]?.rotulo ?? status;
}

/** Os quatro estados da matriz de elegibilidade, sempre com explicação (nenhum autoriza despesa). */
export const STATUS_ELEGIBILIDADE: readonly {
  valor: StatusElegibilidade;
  rotulo: string;
  descricao: string;
}[] = [
  {
    valor: "confirmado_documentalmente",
    rotulo: "Confirmado documentalmente",
    descricao:
      "Um documento anexado ao dossiê, com arquivo enviado, comprova a compatibilidade da despesa. Exige documento de evidência.",
  },
  {
    valor: "condicionado",
    rotulo: "Condicionado",
    descricao:
      "A compatibilidade depende de condição ainda não comprovada (ex.: plano de trabalho não anexado ou não aprovado).",
  },
  {
    valor: "incompativel",
    rotulo: "Incompatível",
    descricao: "A despesa não é compatível com o objeto, o plano ou a norma de referência.",
  },
  {
    valor: "nao_verificado",
    rotulo: "Não verificado",
    descricao: "A despesa ainda não foi analisada com base em documentos.",
  },
];

export function rotuloStatusElegibilidade(status: string): string {
  return STATUS_ELEGIBILIDADE.find((s) => s.valor === status)?.rotulo ?? status;
}

const MIME: Record<string, string> = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "text/csv": "CSV",
  "text/plain": "TXT",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
  "application/vnd.oasis.opendocument.text": "ODT",
};

export function rotuloMime(mime: string): string {
  return MIME[mime] ?? mime;
}

// ------------------------------------------------------------------ arquivos

/**
 * Limite padrão do servidor (UPLOAD_MAX_BYTES = 20 MB). A verificação no cliente só evita um
 * envio inútil: a regra é do servidor, que responde 413 acima do limite configurado.
 */
export const LIMITE_ARQUIVO_BYTES = 20 * 1024 * 1024;
/** Tipos aceitos pelo servidor, que confirma o tipo pelo CONTEÚDO (415 = arquivo_recusado). */
export const EXTENSOES_ACEITAS = [
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".docx",
  ".xlsx",
  ".odt",
  ".csv",
  ".txt",
] as const;
export const DESCRICAO_TIPOS_ACEITOS = "PDF, PNG, JPEG, DOCX, XLSX, ODT, CSV ou TXT";

export function validarArquivo(arquivo: File | null | undefined): string | undefined {
  if (!arquivo) return "Selecione um arquivo.";
  if (arquivo.size === 0) return "O arquivo está vazio.";
  if (arquivo.size > LIMITE_ARQUIVO_BYTES) {
    return `O arquivo excede o limite de ${LIMITE_ARQUIVO_BYTES / (1024 * 1024)} MB.`;
  }
  const nome = arquivo.name.toLowerCase();
  if (!EXTENSOES_ACEITAS.some((extensao) => nome.endsWith(extensao))) {
    return `Tipo de arquivo não aceito. Envie ${DESCRICAO_TIPOS_ACEITOS}.`;
  }
  if (arquivo.name.length > 255) return "O nome do arquivo deve ter no máximo 255 caracteres.";
  return undefined;
}

/** Documentos com ao menos uma versão enviada (podem servir de evidência). */
export function documentosComArquivo(documentos: DocumentoDossie[]): DocumentoDossie[] {
  return documentos.filter((documento) => documento.versao_atual > 0);
}

const segmento = (valor: string | number) => encodeURIComponent(String(valor));

export function urlArquivoVersao(dossieId: string, documentoId: string, versao: number): string {
  return `/api/v1/dossies/${segmento(dossieId)}/documentos/${segmento(documentoId)}/versoes/${segmento(versao)}/arquivo`;
}

export function urlRelatorioCsv(dossieId: string): string {
  return `/api/v1/dossies/${segmento(dossieId)}/relatorio.csv`;
}

// ------------------------------------------------------------------ consultas

export function useDossies(habilitada = true) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_DOSSIES.lista,
    queryFn: () => executar((c) => c.GET("/api/v1/dossies")),
    enabled: habilitada,
    retry: repetir,
  });
}

export function useDossie(id: string) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_DOSSIES.detalhe(id),
    queryFn: () =>
      executar((c) => c.GET("/api/v1/dossies/{dossie_id}", { params: { path: { dossie_id: id } } })),
    retry: repetir,
  });
}

/** Emendas da base consolidada favorecidas a um CNPJ (para vincular ao dossiê). */
export function useEmendasDoFavorecido(cnpj: string, ano: number | null, habilitada: boolean) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_DOSSIES.emendasDoFavorecido(cnpj, ano),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/emendas", {
          params: { query: { cnpj, ano: ano ?? undefined, limit: TAMANHO_PAGINA_EMENDAS } },
        }),
      ),
    enabled: habilitada,
    retry: repetir,
  });
}

// ------------------------------------------------------------------ mutações

/** Toda escrita no dossiê invalida o relatório (documentos, matriz, valores e ressalvas). */
function useInvalidarDossie(dossieId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: CHAVES_DOSSIES.detalhe(dossieId) });
}

export function useCriarDossie() {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dados: NovoDossie) => executar((c) => c.POST("/api/v1/dossies", { body: dados })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CHAVES_DOSSIES.lista }),
  });
}

export function useCriarDocumento(dossieId: string) {
  const executar = useExecutarAutenticado();
  const invalidar = useInvalidarDossie(dossieId);
  return useMutation({
    mutationFn: (dados: NovoDocumento) =>
      executar((c) =>
        c.POST("/api/v1/dossies/{dossie_id}/documentos", {
          params: { path: { dossie_id: dossieId } },
          body: dados,
        }),
      ),
    onSuccess: invalidar,
  });
}

export type ExclusaoDocumento = Esquemas["ExclusaoDocumentoOut"];

/** Motivo da exclusão lógica de documento (ExclusaoDocumentoIn: 5 a 500 caracteres). */
export const MOTIVO_EXCLUSAO_MIN = 5;
export const MOTIVO_EXCLUSAO_MAX = 500;

/**
 * Exclusão LÓGICA de documento (P16): o documento sai da lista na hora; o arquivo só é apagado
 * a partir de `expurgo_a_partir_de` (depois da carência E do fim da retenção). 409
 * `documento_em_uso` quando é evidência do plano, da elegibilidade ou da execução.
 */
export function useExcluirDocumento(dossieId: string) {
  const executar = useExecutarAutenticado();
  const queryClient = useQueryClient();
  const invalidar = useInvalidarDossie(dossieId);
  return useMutation({
    mutationFn: ({ documentoId, motivo }: { documentoId: string; motivo: string }) =>
      executar((c) =>
        c.POST("/api/v1/dossies/{dossie_id}/documentos/{documento_id}/excluir", {
          params: { path: { dossie_id: dossieId, documento_id: documentoId } },
          body: { motivo },
        }),
      ),
    onSuccess: (_resultado, { documentoId }) => {
      // some da lista imediatamente; a releitura confirma o estado do servidor
      queryClient.setQueryData<RelatorioDossie>(CHAVES_DOSSIES.detalhe(dossieId), (atual) =>
        atual ? { ...atual, documentos: atual.documentos.filter((d) => d.id !== documentoId) } : atual,
      );
      return invalidar();
    },
  });
}

export function useEnviarVersao(dossieId: string) {
  const requisitar = useRequisicaoAutenticada();
  const invalidar = useInvalidarDossie(dossieId);
  return useMutation({
    mutationFn: ({
      documentoId,
      arquivo,
      aoProgresso,
    }: {
      documentoId: string;
      arquivo: File;
      aoProgresso?: (fracao: number) => void;
    }) => {
      const url = `/api/v1/dossies/${segmento(dossieId)}/documentos/${segmento(documentoId)}/versoes?nome=${encodeURIComponent(arquivo.name)}`;
      return requisitar((csrf) => enviarBinario<VersaoDocumento>(url, arquivo, { csrf, aoProgresso }));
    },
    onSuccess: invalidar,
  });
}

export function useSalvarPlano(dossieId: string) {
  const executar = useExecutarAutenticado();
  const invalidar = useInvalidarDossie(dossieId);
  return useMutation({
    mutationFn: (dados: PlanoTrabalho) =>
      executar((c) =>
        c.PUT("/api/v1/dossies/{dossie_id}/plano", {
          params: { path: { dossie_id: dossieId } },
          body: dados,
        }),
      ),
    onSuccess: invalidar,
  });
}

export function useAdicionarMeta(dossieId: string) {
  const executar = useExecutarAutenticado();
  const invalidar = useInvalidarDossie(dossieId);
  return useMutation({
    mutationFn: (dados: NovaMeta) =>
      executar((c) =>
        c.POST("/api/v1/dossies/{dossie_id}/plano/metas", {
          params: { path: { dossie_id: dossieId } },
          body: dados,
        }),
      ),
    onSuccess: invalidar,
  });
}

export function useAdicionarItemDespesa(dossieId: string) {
  const executar = useExecutarAutenticado();
  const invalidar = useInvalidarDossie(dossieId);
  return useMutation({
    mutationFn: (dados: NovoItemDespesa) =>
      executar((c) =>
        c.POST("/api/v1/dossies/{dossie_id}/plano/itens", {
          params: { path: { dossie_id: dossieId } },
          body: dados,
        }),
      ),
    onSuccess: invalidar,
  });
}

export function useRevisarElegibilidade(dossieId: string) {
  const executar = useExecutarAutenticado();
  const invalidar = useInvalidarDossie(dossieId);
  return useMutation({
    mutationFn: (dados: RevisaoElegibilidade) =>
      executar((c) =>
        c.POST("/api/v1/dossies/{dossie_id}/elegibilidade", {
          params: { path: { dossie_id: dossieId } },
          body: dados,
        }),
      ),
    onSuccess: invalidar,
  });
}

export function useRegistrarLancamento(dossieId: string) {
  const executar = useExecutarAutenticado();
  const invalidar = useInvalidarDossie(dossieId);
  return useMutation({
    mutationFn: (dados: NovoLancamento) =>
      executar((c) =>
        c.POST("/api/v1/dossies/{dossie_id}/lancamentos", {
          params: { path: { dossie_id: dossieId } },
          body: dados,
        }),
      ),
    onSuccess: invalidar,
  });
}

export function useConciliar(dossieId: string) {
  const executar = useExecutarAutenticado();
  const invalidar = useInvalidarDossie(dossieId);
  return useMutation({
    mutationFn: (dados: NovaConciliacao) =>
      executar((c) =>
        c.POST("/api/v1/dossies/{dossie_id}/conciliacoes", {
          params: { path: { dossie_id: dossieId } },
          body: dados,
        }),
      ),
    onSuccess: invalidar,
  });
}
