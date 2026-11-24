/**
 * Importação de arquivos oficiais (staging → mapeamento → validação → revisão humana).
 *
 * LIMITAÇÃO DO CONTRATO: a API não lista os modelos nem as fontes aceitas por modelo antes do
 * envio (`campos_do_modelo` só vem no relatório de um lote já enviado). A lista abaixo replica
 * `MODELOS` de apps/api/src/virtusgov/importacao.py (24/11/2026); o servidor continua sendo a
 * regra final (422 `origem_invalida`). O layout do arquivo NÃO é presumido: quem envia informa
 * a coluna de cada campo.
 *
 * Sem importações: testado diretamente pelo Playwright (e2e/importacoes.spec.ts).
 */
export interface ModeloImportacao {
  valor: string;
  rotulo: string;
  descricao: string;
  /** Códigos das fontes do catálogo permitidas para o modelo. */
  fontes: readonly string[];
}

export const MODELOS_IMPORTACAO: readonly ModeloImportacao[] = [
  {
    valor: "emendas_estaduais",
    rotulo: "Emendas estaduais",
    descricao: "Exportação oficial de emendas estaduais de Goiás (SISLOG ou dados abertos).",
    fontes: ["goias.sislog", "goias.dados_abertos"],
  },
  {
    valor: "repasses_fns",
    rotulo: "Repasses do Fundo Nacional de Saúde",
    descricao: "Arquivo de repasses obtido na consulta pública do FNS.",
    fontes: ["fns"],
  },
  {
    valor: "planos_investsus",
    rotulo: "Propostas e planos (InvestSUS)",
    descricao: "Exportação institucional autorizada de propostas do InvestSUS.",
    fontes: ["investsus"],
  },
];

export function rotuloModelo(modelo: string): string {
  return MODELOS_IMPORTACAO.find((m) => m.valor === modelo)?.rotulo ?? modelo;
}

const CAMPOS: Record<string, string> = {
  numero_emenda: "Número da emenda",
  ano: "Ano",
  autor: "Autor",
  cnpj_beneficiario: "CNPJ do beneficiário",
  municipio_ibge: "Município (código IBGE)",
  valor: "Valor",
  situacao: "Situação",
  data: "Data",
  competencia: "Competência",
  bloco: "Bloco de financiamento",
  acao: "Ação",
  data_pagamento: "Data do pagamento",
  documento: "Documento",
  numero_proposta: "Número da proposta",
  objeto: "Objeto",
  valor_proposto: "Valor proposto",
};

/** Rótulo do campo de destino; nomes desconhecidos aparecem como vieram da API. */
export function rotuloCampo(campo: string): string {
  return CAMPOS[campo] ?? campo;
}

const TIPOS: Record<string, string> = {
  texto: "Texto",
  ano: "Ano com 4 dígitos (1990–2100)",
  cnpj: "CNPJ (numérico ou alfanumérico) com dígitos verificadores",
  ibge: "Código IBGE com 7 dígitos",
  valor: "Valor monetário (ex.: 1.234,56)",
  data: "Data (dd/mm/aaaa ou aaaa-mm-dd)",
};

export function descreverTipoCampo(tipo: string): string {
  return TIPOS[tipo] ?? tipo;
}

const STATUS: Record<string, { rotulo: string; descricao: string }> = {
  recebido: {
    rotulo: "Recebido",
    descricao: "Arquivo guardado em área de preparação; falta mapear as colunas e validar.",
  },
  validado: {
    rotulo: "Validado",
    descricao: "Sem erros de validação; aguarda revisão humana (aprovação ou rejeição).",
  },
  com_erros: {
    rotulo: "Com erros",
    descricao: "Há linhas com erros: o lote não pode ser aprovado. Corrija o arquivo e envie de novo.",
  },
  aprovado: {
    rotulo: "Aprovado",
    descricao: "Aprovado em revisão humana. Nada é publicado automaticamente.",
  },
  rejeitado: { rotulo: "Rejeitado", descricao: "Rejeitado em revisão humana." },
};

export function rotuloStatusLote(status: string): string {
  return STATUS[status]?.rotulo ?? status;
}

export function descreverStatusLote(status: string): string {
  return STATUS[status]?.descricao ?? "";
}

/** Lote ainda pode ser (re)mapeado? A API recusa (409) após a revisão. */
export function lotePodeMapear(status: string): boolean {
  return status !== "aprovado" && status !== "rejeitado";
}

/** Lote pronto para revisão? A API exige mapeamento validado (409 antes disso). */
export function lotePodeRevisar(status: string): boolean {
  return status === "validado" || status === "com_erros";
}

// ------------------------------------------------------------------ arquivo e mapeamento

/** Limite padrão do servidor (UPLOAD_MAX_BYTES = 20 MB); acima disso a API responde 413. */
export const LIMITE_CSV_BYTES = 20 * 1024 * 1024;

export function validarArquivoCsv(arquivo: { name: string; size: number } | null): string | undefined {
  if (!arquivo) return "Selecione um arquivo CSV.";
  if (arquivo.size === 0) return "O arquivo está vazio.";
  if (arquivo.size > LIMITE_CSV_BYTES) {
    return `O arquivo excede o limite de ${LIMITE_CSV_BYTES / (1024 * 1024)} MB.`;
  }
  if (!arquivo.name.toLowerCase().endsWith(".csv")) return "Envie um arquivo .csv (texto).";
  if (arquivo.name.length > 255) return "O nome do arquivo deve ter no máximo 255 caracteres.";
  return undefined;
}

export interface CampoDoModelo {
  tipo: string;
  obrigatorio: boolean;
}

/** Lê `campos_do_modelo` (objeto livre no contrato) com tolerância a formatos inesperados. */
export function lerCamposDoModelo(
  bruto: Record<string, Record<string, unknown>>,
): [string, CampoDoModelo][] {
  return Object.entries(bruto).map(([campo, definicao]) => [
    campo,
    {
      tipo: typeof definicao.tipo === "string" ? definicao.tipo : "texto",
      obrigatorio: definicao.obrigatorio === true,
    },
  ]);
}

/**
 * Confere o mapeamento antes de enviar (mesmas regras da API): todo campo obrigatório precisa
 * de coluna e só colunas existentes no arquivo são aceitas. Campos opcionais sem coluna saem.
 */
export function validarMapeamento(
  campos: readonly [string, CampoDoModelo][],
  colunas: readonly string[],
  escolhas: Record<string, string>,
): { mapeamento: Record<string, string>; erros: Record<string, string> } {
  const mapeamento: Record<string, string> = {};
  const erros: Record<string, string> = {};
  for (const [campo, { obrigatorio }] of campos) {
    const coluna = escolhas[campo]?.trim() ?? "";
    if (!coluna) {
      if (obrigatorio) erros[campo] = "Campo obrigatório: escolha a coluna do arquivo.";
      continue;
    }
    if (!colunas.includes(coluna)) {
      erros[campo] = "Esta coluna não existe no arquivo.";
      continue;
    }
    mapeamento[campo] = coluna;
  }
  return { mapeamento, erros };
}
