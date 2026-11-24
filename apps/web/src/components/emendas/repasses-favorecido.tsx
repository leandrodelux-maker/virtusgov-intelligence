"use client";

import { Landmark } from "lucide-react";
import { useMemo } from "react";

import { EstadoVazio } from "@/components/dados/estados";
import { ValorMonetario } from "@/components/dados/valor";
import { Alert } from "@/components/ui/alert";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import type { EmendaDetalhe } from "@/lib/consultas";
import { formatarAnoMes, formatarCnpj, formatarInstante, NAO_INFORMADO } from "@/lib/formatacao";

type Repasse = EmendaDetalhe["repasses_por_favorecido"][number];

export const RESSALVA_REPASSES =
  "Valor recebido pelo favorecido segundo a CGU; não é saldo nem crédito conciliado.";

const coluna = criarColunas<Repasse>();

function colunasRepasses(): ColunasTabela<Repasse> {
  return [
    coluna.accessor("ano_mes", {
      header: "Mês/ano",
      meta: { classe: "whitespace-nowrap tabular-nums" },
      cell: (info) => formatarAnoMes(info.getValue()),
    }),
    coluna.accessor("favorecido_cnpj", {
      header: "Favorecido",
      meta: { cabecalhoDaLinha: true, classe: "min-w-56" },
      cell: (info) => {
        const r = info.row.original;
        return (
          <span className="block">
            <span className="block font-medium">{r.favorecido ?? <span className="text-muted-foreground">{NAO_INFORMADO}</span>}</span>
            <span className="block text-xs tabular-nums text-muted-foreground">CNPJ {formatarCnpj(r.favorecido_cnpj)}</span>
            {r.natureza_juridica ? <span className="block text-xs text-muted-foreground">{r.natureza_juridica}</span> : null}
          </span>
        );
      },
    }),
    coluna.accessor("municipio", {
      header: "Município/UF",
      meta: { classe: "min-w-32" },
      cell: (info) => {
        const r = info.row.original;
        const local = [r.municipio, r.uf].filter(Boolean).join(" — ");
        return local || <span className="text-muted-foreground">{NAO_INFORMADO}</span>;
      },
    }),
    coluna.accessor("valor", {
      header: "Valor recebido",
      meta: { numerico: true, classe: "whitespace-nowrap" },
      cell: (info) => <ValorMonetario valor={info.getValue()} />,
    }),
    coluna.accessor((r) => r.proveniencia.coletado_em, {
      id: "proveniencia",
      header: "Fonte e coleta",
      meta: { classe: "min-w-44" },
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
}

/**
 * Repasses por favorecido e mês (EmendaDetalhe.repasses_por_favorecido, download oficial da
 * CGU, só pessoa jurídica; até 500, mais recentes primeiro). Valor RECEBIDO pelo favorecido —
 * não é saldo nem crédito conciliado, e não se soma às fases dos documentos.
 */
export function RepassesFavorecido({ repasses }: { repasses: Repasse[] }) {
  const colunas = useMemo(() => colunasRepasses(), []);
  return (
    <div className="space-y-3">
      <Alert variant="info" titulo="Ressalva">
        {RESSALVA_REPASSES}
      </Alert>
      {repasses.length === 0 ? (
        <EstadoVazio icone={Landmark} titulo="Nenhum repasse por favorecido na base">
          <p>A base consolidada não tem repasses por favorecido registrados para esta emenda até o momento.</p>
        </EstadoVazio>
      ) : (
        <TabelaDados
          colunas={colunas}
          dados={repasses}
          idDaLinha={(r) => `${r.ano_mes}-${r.favorecido_cnpj}-${r.municipio ?? ""}-${r.uf ?? ""}-${r.valor ?? ""}`}
          rotuloRegiao="Tabela de repasses por favorecido (role horizontalmente para ver todas as colunas)"
          legenda={
            <>
              Repasses por favorecido e mês, mais recentes primeiro ({repasses.length}{" "}
              {repasses.length === 1 ? "registro" : "registros"}
              {repasses.length >= 500 ? ", limitados aos 500 mais recentes" : ""}). Valores em reais (BRL); horários de
              Brasília. {RESSALVA_REPASSES}
            </>
          }
        />
      )}
    </div>
  );
}
