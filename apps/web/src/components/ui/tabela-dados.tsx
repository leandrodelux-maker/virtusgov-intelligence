"use client";

import {
  createColumnHelper,
  metaHelper,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
} from "@tanstack/react-table";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Tabela densa sobre o TanStack Table v9 (`useTable` + `tableFeatures`). O TanStack cuida só do
 * modelo de linhas/colunas; a marcação semântica (caption, th com scope, região rolável
 * focável) é nossa. Ordenação e paginação ficam no servidor (cursor da API).
 */
export interface MetaColuna {
  /** Números e valores monetários alinham à direita. */
  numerico?: boolean;
  /** Classes extras para th e td da coluna. */
  classe?: string;
  /** A célula desta coluna nomeia a linha (vira <th scope="row">). */
  cabecalhoDaLinha?: boolean;
}

export const recursosTabela = tableFeatures({ columnMeta: metaHelper<MetaColuna>() });
export type RecursosTabela = typeof recursosTabela;

export function criarColunas<TDado extends RowData>() {
  return createColumnHelper<RecursosTabela, TDado>();
}

export type ColunasTabela<TDado extends RowData> = ColumnDef<RecursosTabela, TDado, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any -- colunas heterogêneas (cada uma com seu tipo de valor)

export interface TabelaDadosProps<TDado extends RowData> {
  colunas: ColunasTabela<TDado>;
  dados: TDado[];
  idDaLinha: (linha: TDado) => string;
  /** Legenda da tabela (obrigatória: descreve conteúdo e fonte). */
  legenda: ReactNode;
  legendaOculta?: boolean;
  /** Nome da região rolável (anunciado ao receber foco). */
  rotuloRegiao: string;
  className?: string;
  /** Rodapé dentro da moldura (ex.: "Carregar mais"). */
  rodape?: ReactNode;
}

export function TabelaDados<TDado extends RowData>({
  colunas,
  dados,
  idDaLinha,
  legenda,
  legendaOculta = false,
  rotuloRegiao,
  className,
  rodape,
}: TabelaDadosProps<TDado>) {
  const tabela = useTable({
    features: recursosTabela,
    columns: colunas,
    data: dados,
    getRowId: idDaLinha,
  });

  return (
    <div className={cn("overflow-hidden rounded-md border bg-surface", className)}>
      {/* Texto visível da legenda FORA da área rolável: não corta nem some quando a tabela é mais
          larga que a tela. A <caption> abaixo (oculta) continua nomeando a tabela para leitores de
          tela; este bloco repete o mesmo texto e por isso fica fora da árvore de acessibilidade
          (as legendas não têm elementos interativos). */}
      {legendaOculta ? null : (
        <div aria-hidden="true" className="border-b px-4 py-2.5 text-left text-xs leading-5 text-muted-foreground">
          {legenda}
        </div>
      )}
      {/* região rolável focável: permite rolar a tabela pelo teclado em telas estreitas.
          `relative` a torna o bloco de contenção de textos .sr-only (posição absoluta) das
          células, que de outro modo escapariam do recorte e criariam rolagem na página.
          O anel de foco é interno (a moldura tem overflow-hidden e cortaria um anel externo) e a
          sombra lateral indica que há colunas fora da vista. */}
      <div
        role="region"
        aria-label={rotuloRegiao}
        tabIndex={0}
        className="sombra-rolagem-x relative overflow-x-auto focus-visible:outline-offset-[-2px]"
      >
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{legenda}</caption>
          <thead className="bg-surface-muted/60">
            {tabela.getHeaderGroups().map((grupo) => (
              <tr key={grupo.id}>
                {grupo.headers.map((cabecalho) => {
                  // colunas agrupadas: cadeias de placeholders viram um th com rowSpan
                  if (cabecalho.rowSpan === 0) return null;
                  const meta = cabecalho.column.columnDef.meta;
                  const grupoDeColunas =
                    !cabecalho.isPlaceholder && cabecalho.column.columns.length > 0;
                  return (
                    <th
                      key={cabecalho.id}
                      scope={grupoDeColunas ? "colgroup" : "col"}
                      colSpan={cabecalho.colSpan > 1 ? cabecalho.colSpan : undefined}
                      rowSpan={cabecalho.rowSpan > 1 ? cabecalho.rowSpan : undefined}
                      className={cn(
                        "border-b px-3 py-2 text-left align-bottom text-xs font-semibold text-muted-foreground first:pl-4 last:pr-4",
                        meta?.numerico && !grupoDeColunas && "text-right",
                        grupoDeColunas && "border-x text-center",
                        meta?.classe,
                      )}
                    >
                      <tabela.FlexRender header={cabecalho} />
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {tabela.getRowModel().rows.map((linha) => (
              <tr key={linha.id} className="border-b last:border-b-0 hover:bg-surface-muted/40">
                {linha.getAllCells().map((celula) => {
                  const meta = celula.column.columnDef.meta;
                  const Celula = meta?.cabecalhoDaLinha ? "th" : "td";
                  return (
                    <Celula
                      key={celula.id}
                      scope={meta?.cabecalhoDaLinha ? "row" : undefined}
                      className={cn(
                        "px-3 py-2.5 align-top text-left font-normal first:pl-4 last:pr-4",
                        meta?.numerico && "text-right whitespace-nowrap tabular-nums",
                        meta?.classe,
                      )}
                    >
                      <tabela.FlexRender cell={celula} />
                    </Celula>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rodape ? <div className="border-t px-4 py-3">{rodape}</div> : null}
    </div>
  );
}
