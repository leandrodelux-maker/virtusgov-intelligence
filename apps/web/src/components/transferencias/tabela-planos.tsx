"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { ValorMonetario } from "@/components/dados/valor";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { formatarCnpj, formatarInstante, NAO_INFORMADO } from "@/lib/formatacao";
import { rotuloSituacaoFonte } from "@/lib/filtros-transferencias";
import type { PlanoAcaoResumo } from "@/lib/transferencias-especiais";

const coluna = criarColunas<PlanoAcaoResumo>();

function Ausente() {
  return <span className="text-muted-foreground">{NAO_INFORMADO}</span>;
}

export const COLUNAS_PLANOS: ColunasTabela<PlanoAcaoResumo> = [
  coluna.accessor("plano_id", {
    header: "Plano de ação",
    meta: { cabecalhoDaLinha: true, classe: "min-w-40" },
    cell: (info) => {
      const p = info.row.original;
      return (
        <span className="block">
          <Link
            href={`/transferencias-especiais/${p.plano_id}`}
            className="whitespace-nowrap font-medium text-primary underline-offset-4 hover:underline"
          >
            {p.codigo ?? `Plano ${p.plano_id}`}
          </Link>
          <span className="block text-xs text-muted-foreground">{p.ano ? `Ano ${p.ano}` : "Ano não informado"}</span>
        </span>
      );
    },
  }),
  coluna.accessor("codigo_emenda", {
    header: "Emenda e parlamentar",
    meta: { classe: "min-w-44" },
    cell: (info) => {
      const p = info.row.original;
      return (
        <span className="block">
          <span className="block tabular-nums">{p.codigo_emenda ?? <Ausente />}</span>
          {p.parlamentar ? <span className="block text-xs text-muted-foreground">{p.parlamentar}</span> : null}
        </span>
      );
    },
  }),
  coluna.accessor("beneficiario", {
    header: "Beneficiário",
    meta: { classe: "min-w-52" },
    cell: (info) => {
      const p = info.row.original;
      return (
        <span className="block">
          <span className="block">{p.beneficiario ?? <Ausente />}</span>
          <span className="block text-xs tabular-nums text-muted-foreground">
            {p.beneficiario_cnpj ? `CNPJ ${formatarCnpj(p.beneficiario_cnpj)}` : "CNPJ não informado"}
            {p.uf ? ` · ${p.uf}` : ""}
          </span>
        </span>
      );
    },
  }),
  coluna.accessor("situacao", {
    header: "Situação",
    meta: { classe: "min-w-28" },
    cell: (info) => rotuloSituacaoFonte(info.getValue()) ?? <Ausente />,
  }),
  coluna.accessor("custeio", {
    header: "Custeio",
    meta: { numerico: true, classe: "whitespace-nowrap" },
    cell: (info) => <ValorMonetario valor={info.getValue()} />,
  }),
  coluna.accessor("investimento", {
    header: "Investimento",
    meta: { numerico: true, classe: "whitespace-nowrap" },
    cell: (info) => <ValorMonetario valor={info.getValue()} />,
  }),
  coluna.accessor((p) => p.proveniencia.coletado_em, {
    id: "proveniencia",
    header: "Fonte e coleta",
    meta: { classe: "min-w-40" },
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
  }),
];

/** Tabela de planos de ação (consulta e detalhe da emenda). */
export function TabelaPlanos({
  planos,
  legenda,
  rodape,
}: {
  planos: PlanoAcaoResumo[];
  legenda: ReactNode;
  rodape?: ReactNode;
}) {
  return (
    <TabelaDados
      colunas={COLUNAS_PLANOS}
      dados={planos}
      idDaLinha={(p) => String(p.plano_id)}
      legenda={legenda}
      rotuloRegiao="Tabela de planos de ação (role horizontalmente para ver todas as colunas)"
      rodape={rodape}
    />
  );
}
