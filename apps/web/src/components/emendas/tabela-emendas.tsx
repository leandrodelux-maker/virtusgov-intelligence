"use client";

import Link from "next/link";
import { useMemo, type ReactNode } from "react";

import { ValorMonetario } from "@/components/dados/valor";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import type { EmendaResumo } from "@/lib/consultas";
import { formatarCnpj, formatarInstante, NAO_INFORMADO } from "@/lib/formatacao";

const coluna = criarColunas<EmendaResumo>();

/**
 * Valor de uma fase para o favorecido filtrado. A emenda pode ter sido encontrada só pelos
 * repasses ao CNPJ (download da CGU), sem documento financeiro vinculado a ele: nesse caso a
 * API devolve `documentos: 0` e valores nulos — exibido como ausência, nunca como R$ 0,00.
 */
function ValorDoFavorecido({ emenda, valor }: { emenda: EmendaResumo; valor: string | null }) {
  if (emenda.valores_do_favorecido?.documentos === 0) {
    return <span className="whitespace-nowrap text-muted-foreground">Sem documentos vinculados</span>;
  }
  return <ValorMonetario valor={valor} />;
}

function colunasEmendas(cnpj: string | undefined): ColunasTabela<EmendaResumo> {
  const base = [
    coluna.accessor("ano", {
      header: "Ano",
      meta: { classe: "w-16 tabular-nums" },
    }),
    coluna.accessor("codigo", {
      header: "Código",
      meta: { cabecalhoDaLinha: true, classe: "min-w-32" },
      cell: (info) => {
        const emenda = info.row.original;
        return (
          <span className="block">
            <Link
              href={`/emendas/${emenda.id}`}
              className="whitespace-nowrap font-medium text-primary underline-offset-4 hover:underline"
            >
              {emenda.codigo}
            </Link>
            {emenda.numero || emenda.tipo ? (
              <span className="block text-xs text-muted-foreground">
                {[emenda.numero ? `Nº ${emenda.numero}` : null, emenda.tipo]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            ) : null}
          </span>
        );
      },
    }),
    coluna.accessor("autor", {
      header: "Autor",
      meta: { classe: "min-w-36" },
      cell: (info) => info.getValue() ?? <span className="text-muted-foreground">{NAO_INFORMADO}</span>,
    }),
    coluna.accessor("localidade_do_gasto", {
      header: "Localidade do gasto",
      meta: { classe: "min-w-36" },
      cell: (info) => {
        const emenda = info.row.original;
        return (
          <span className="block">
            {emenda.localidade_do_gasto ?? (
              <span className="text-muted-foreground">{NAO_INFORMADO}</span>
            )}
            {emenda.funcao ? (
              <span className="block text-xs text-muted-foreground">{emenda.funcao}</span>
            ) : null}
          </span>
        );
      },
    }),
    coluna.accessor((emenda) => emenda.valores_cgu.pago, {
      id: "pago_cgu",
      header: "Pago (CGU)",
      meta: { numerico: true },
      cell: (info) => <ValorMonetario valor={info.getValue()} />,
    }),
  ];

  const favorecido = cnpj
    ? [
        coluna.group({
          id: "favorecido",
          header: () => (
            <>
              Documentos do favorecido
              <span className="block font-normal">CNPJ {formatarCnpj(cnpj)}</span>
            </>
          ),
          columns: coluna.columns([
            coluna.accessor((emenda) => emenda.valores_do_favorecido?.empenho ?? null, {
              id: "favorecido_empenho",
              header: "Empenho",
              meta: { numerico: true },
              cell: (info) => <ValorDoFavorecido emenda={info.row.original} valor={info.getValue()} />,
            }),
            coluna.accessor((emenda) => emenda.valores_do_favorecido?.liquidacao ?? null, {
              id: "favorecido_liquidacao",
              header: "Liquidação",
              meta: { numerico: true },
              cell: (info) => <ValorDoFavorecido emenda={info.row.original} valor={info.getValue()} />,
            }),
            coluna.accessor((emenda) => emenda.valores_do_favorecido?.pagamento ?? null, {
              id: "favorecido_pagamento",
              header: "Pagamento",
              meta: { numerico: true },
              cell: (info) => <ValorDoFavorecido emenda={info.row.original} valor={info.getValue()} />,
            }),
          ]),
        }),
      ]
    : [];

  const proveniencia = coluna.accessor((emenda) => emenda.proveniencia.coletado_em, {
    id: "proveniencia",
    header: "Proveniência",
    meta: { classe: "min-w-36" },
    cell: (info) => {
      const { fonte, coletado_em: coletadoEm, versao } = info.row.original.proveniencia;
      return (
        <span className="block text-xs leading-5 text-muted-foreground">
          <span className="block text-foreground">{fonte ?? "Fonte não informada"}</span>
          {coletadoEm ? (
            <>
              Coletado em <time dateTime={coletadoEm}>{formatarInstante(coletadoEm)}</time>
            </>
          ) : (
            "Coleta não informada"
          )}
          {versao != null ? ` · versão ${versao}` : null}
        </span>
      );
    },
  });

  return [...base, ...favorecido, proveniencia] as ColunasTabela<EmendaResumo>;
}

export function TabelaEmendas({
  emendas,
  cnpj,
  haMais,
  rodape,
}: {
  emendas: EmendaResumo[];
  cnpj: string | undefined;
  haMais: boolean;
  rodape: ReactNode;
}) {
  const colunas = useMemo(() => colunasEmendas(cnpj), [cnpj]);
  return (
    <TabelaDados
      colunas={colunas}
      dados={emendas}
      idDaLinha={(emenda) => emenda.id}
      rotuloRegiao="Tabela de emendas (role horizontalmente para ver todas as colunas)"
      legenda={
        <>
          Emendas parlamentares federais da base consolidada. Valores em reais; “Não informado”
          indica ausência do dado na fonte. Pago (CGU) é o total informado pela CGU para a emenda
          {cnpj
            ? "; as colunas do favorecido somam documentos distintos por fase (fases não são somadas entre si) — “Sem documentos vinculados” indica emenda encontrada só pelos repasses ao favorecido"
            : ""}
          . {emendas.length} {emendas.length === 1 ? "emenda carregada" : "emendas carregadas"}
          {haMais ? "; há mais resultados" : ""}.
        </>
      }
      rodape={rodape}
    />
  );
}
