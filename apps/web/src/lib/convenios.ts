"use client";

import type { components } from "@virtusgov/contracts";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { repetir } from "./consultas";
import { validarFormatoCnpj } from "./cnpj";
import { formatarCnpj } from "./formatacao";
import { useExecutarAutenticado } from "./session";

/**
 * Convênios e instrumentos de transferência (GET /api/v1/convenios), da base consolidada.
 * O valor liberado refere-se a repasses da União registrados pela fonte; a execução local é
 * acompanhada nos dossiês. Filtros ficam na URL (`/convenios?municipio_ibge=5213400&vigentes=1`)
 * e espelham a validação da API para não enviar valores que resultariam em 422.
 */
type Esquemas = components["schemas"];
export type Convenio = Esquemas["ConvenioOut"];
export type ConvenioDetalhe = Esquemas["ConvenioDetalhe"];
export type MarcoConvenio = Esquemas["Marco"];

export interface FiltrosConvenios {
  municipio_ibge?: string;
  cnpj?: string;
  situacao?: string;
  vigentes?: boolean;
  limit?: number;
}

export type CampoFiltroConvenio = keyof FiltrosConvenios;
export const CAMPOS_FILTRO_CONVENIOS: readonly CampoFiltroConvenio[] = [
  "municipio_ibge",
  "cnpj",
  "situacao",
  "vigentes",
  "limit",
];

export const ROTULOS_FILTRO_CONVENIOS: Record<CampoFiltroConvenio, string> = {
  municipio_ibge: "Município (código IBGE)",
  cnpj: "CNPJ do convenente",
  situacao: "Situação",
  vigentes: "Somente vigentes",
  limit: "Exibir até",
};

/** A API aceita 1–200 (padrão 50) e não pagina: a lista mostra os primeiros N resultados. */
export const LIMITES_CONVENIOS = [50, 100, 200] as const;
export const LIMITE_PADRAO_CONVENIOS = 50;

export type BrutosConvenios = Partial<Record<CampoFiltroConvenio, string>>;
export type ErrosConvenios = Partial<Record<CampoFiltroConvenio, string>>;

function verdadeiro(valor: string | undefined): boolean {
  return valor === "1" || valor === "true";
}

export function validarFiltrosConvenios(brutos: BrutosConvenios): {
  filtros: FiltrosConvenios;
  erros: ErrosConvenios;
} {
  const filtros: FiltrosConvenios = {};
  const erros: ErrosConvenios = {};

  const municipio = brutos.municipio_ibge?.trim();
  if (municipio) {
    if (!/^\d{7}$/.test(municipio)) erros.municipio_ibge = "O código IBGE tem 7 dígitos.";
    else filtros.municipio_ibge = municipio;
  }

  // numérico ou alfanumérico (mesmo padrão da API), em maiúsculas e sem pontuação
  const cnpj = brutos.cnpj?.trim();
  if (cnpj) {
    const resultado = validarFormatoCnpj(cnpj);
    if (!resultado.ok) erros.cnpj = resultado.erro;
    else filtros.cnpj = resultado.cnpj;
  }

  const situacao = brutos.situacao?.trim().replace(/\s+/g, " ");
  if (situacao) {
    if (situacao.length > 80) erros.situacao = "Use no máximo 80 caracteres.";
    else filtros.situacao = situacao;
  }

  if (verdadeiro(brutos.vigentes?.trim())) filtros.vigentes = true;

  const limite = brutos.limit?.trim();
  if (limite) {
    const numero = /^\d{1,3}$/.test(limite) ? Number.parseInt(limite, 10) : Number.NaN;
    if (!(numero >= 1 && numero <= 200)) erros.limit = "Informe um limite entre 1 e 200.";
    else if (numero !== LIMITE_PADRAO_CONVENIOS) filtros.limit = numero;
  }

  return { filtros, erros };
}

export function lerFiltrosConveniosDaUrl(params: URLSearchParams): {
  filtros: FiltrosConvenios;
  invalidos: CampoFiltroConvenio[];
} {
  const brutos: BrutosConvenios = {};
  for (const campo of CAMPOS_FILTRO_CONVENIOS) {
    const valor = params.get(campo);
    if (valor !== null) brutos[campo] = valor;
  }
  const { filtros, erros } = validarFiltrosConvenios(brutos);
  return { filtros, invalidos: CAMPOS_FILTRO_CONVENIOS.filter((c) => erros[c]) };
}

/** Parâmetros na ordem canônica (URL). `vigentes` vira "1"; o limite padrão é omitido. */
export function filtrosConveniosParaParams(filtros: FiltrosConvenios): URLSearchParams {
  const params = new URLSearchParams();
  if (filtros.municipio_ibge) params.set("municipio_ibge", filtros.municipio_ibge);
  if (filtros.cnpj) params.set("cnpj", filtros.cnpj);
  if (filtros.situacao) params.set("situacao", filtros.situacao);
  if (filtros.vigentes) params.set("vigentes", "1");
  if (filtros.limit && filtros.limit !== LIMITE_PADRAO_CONVENIOS) {
    params.set("limit", String(filtros.limit));
  }
  return params;
}

/** Há filtro de conteúdo aplicado? (o limite não restringe o que é buscado) */
export function temFiltrosConvenios(filtros: FiltrosConvenios): boolean {
  return Boolean(filtros.municipio_ibge || filtros.cnpj || filtros.situacao || filtros.vigentes);
}

export function descreverFiltroConvenio(
  campo: CampoFiltroConvenio,
  filtros: FiltrosConvenios,
): string | null {
  const valor = filtros[campo];
  if (valor === undefined || valor === false) return null;
  if (campo === "vigentes") return ROTULOS_FILTRO_CONVENIOS.vigentes;
  if (campo === "cnpj") return `${ROTULOS_FILTRO_CONVENIOS.cnpj}: ${formatarCnpj(String(valor))}`;
  return `${ROTULOS_FILTRO_CONVENIOS[campo]}: ${String(valor)}`;
}

// ------------------------------------------------------------------ vigência

export type VarianteVigencia = "sucesso" | "aviso" | "erro" | "neutro";

const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

/**
 * Selo de vigência a partir de `dias_para_fim_vigencia` (calculado pela API no fuso de
 * Brasília). Descreve só a data de fim informada pela fonte — a situação oficial do
 * instrumento é a coluna "Situação". Datas incoerentes na fonte prevalecem sobre a contagem.
 */
export function descreverVigencia(
  diasParaFim: number | null,
  datasInconsistentes: boolean,
): { rotulo: string; variante: VarianteVigencia } {
  if (datasInconsistentes) return { rotulo: "Datas incoerentes na fonte", variante: "erro" };
  if (diasParaFim === null) return { rotulo: "Fim da vigência não informado", variante: "neutro" };
  if (diasParaFim < 0) {
    return { rotulo: `Vigência encerrada há ${dias(-diasParaFim)}`, variante: "neutro" };
  }
  if (diasParaFim === 0) return { rotulo: "Vigência termina hoje", variante: "aviso" };
  return {
    rotulo: `Faltam ${dias(diasParaFim)} para o fim`,
    variante: diasParaFim <= 90 ? "aviso" : "sucesso",
  };
}

// ------------------------------------------------------------------ consultas

export const CHAVES_CONVENIOS = {
  lista: (filtros: FiltrosConvenios) => ["convenios", "lista", filtros] as const,
  detalhe: (id: string) => ["convenios", "detalhe", id] as const,
};

export function useConvenios(filtros: FiltrosConvenios) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_CONVENIOS.lista(filtros),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/convenios", {
          params: {
            query: {
              municipio_ibge: filtros.municipio_ibge,
              cnpj: filtros.cnpj,
              situacao: filtros.situacao,
              vigentes: filtros.vigentes ? true : undefined,
              limit: filtros.limit ?? LIMITE_PADRAO_CONVENIOS,
            },
          },
        }),
      ),
    placeholderData: keepPreviousData,
    retry: repetir,
  });
}

export function useConvenio(id: string) {
  const executar = useExecutarAutenticado();
  return useQuery({
    queryKey: CHAVES_CONVENIOS.detalhe(id),
    queryFn: () =>
      executar((c) =>
        c.GET("/api/v1/convenios/{convenio_id}", { params: { path: { convenio_id: id } } }),
      ),
    retry: repetir,
  });
}
