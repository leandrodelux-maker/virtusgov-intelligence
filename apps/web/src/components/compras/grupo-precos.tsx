"use client";

import { CircleCheck, CircleSlash, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import type { GrupoPrecos, ItemAmostra } from "@/lib/compras";
import {
  formatarDecimal,
  formatarInstante,
  formatarInteiro,
  formatarPrecoUnitario,
  NAO_INFORMADO,
} from "@/lib/formatacao";

const coluna = criarColunas<ItemAmostra>();
const POR_PAGINA = 25;

function Texto({ valor }: { valor: string | null }) {
  return valor ? <>{valor}</> : <span className="text-muted-foreground">{NAO_INFORMADO}</span>;
}

function colunasAmostra(excluidos: boolean): ColunasTabela<ItemAmostra> {
  const base: ColunasTabela<ItemAmostra> = [
    coluna.accessor("descricao", {
      header: "Item",
      meta: { cabecalhoDaLinha: true, classe: "min-w-64 max-w-md" },
      cell: (info) => {
        const item = info.row.original;
        return (
          <span className="block space-y-0.5">
            <span className="line-clamp-3 block font-medium">{item.descricao}</span>
            <span className="block text-xs text-muted-foreground">
              Controle PNCP <span className="break-all tabular-nums">{item.numero_controle_pncp}</span> · item{" "}
              {item.item}
            </span>
          </span>
        );
      },
    }),
    coluna.accessor("orgao", {
      header: "Órgão e local",
      meta: { classe: "min-w-48" },
      cell: (info) => {
        const item = info.row.original;
        return (
          <span className="block">
            <Texto valor={item.orgao} />
            <span className="block text-xs text-muted-foreground">
              {item.municipio_ibge ? `IBGE ${item.municipio_ibge}` : "Município não informado"} ·{" "}
              {item.uf ?? "UF não informada"}
            </span>
          </span>
        );
      },
    }),
    // excluídos: sem modalidade e publicação, para a justificativa caber sem rolagem em 1440 px
    ...(excluidos
      ? []
      : [
          coluna.accessor("modalidade", {
            header: "Modalidade",
            meta: { classe: "min-w-32" },
            cell: (info) => <Texto valor={info.getValue()} />,
          }),
          coluna.accessor("publicado_em", {
            header: "Publicação",
            meta: { classe: "whitespace-nowrap" },
            cell: (info) => {
              const valor = info.getValue();
              return valor ? (
                <time dateTime={valor}>{formatarInstante(valor)}</time>
              ) : (
                <span className="text-muted-foreground">{NAO_INFORMADO}</span>
              );
            },
          }),
        ]),
    coluna.accessor("quantidade", {
      header: "Quantidade",
      meta: { numerico: true },
      cell: (info) => {
        const item = info.row.original;
        return (
          <span className="block">
            {formatarDecimal(item.quantidade)}
            <span className="block text-xs text-muted-foreground">
              {item.unidade_original ? `Unidade original: ${item.unidade_original}` : "Unidade original não informada"}
            </span>
          </span>
        );
      },
    }),
    coluna.accessor("valor_unitario", {
      header: "Valor unitário estimado",
      meta: { numerico: true },
      cell: (info) => formatarPrecoUnitario(info.getValue()),
    }),
  ];
  if (!excluidos) return base;
  return [
    ...base,
    coluna.accessor("outlier", {
      header: "Justificativa da exclusão",
      meta: { classe: "min-w-56" },
      cell: (info) => (
        <span className="block text-sm">Excluído: {info.getValue() ?? "motivo não informado"}</span>
      ),
    }),
  ];
}

const COLUNAS_MANTIDOS = colunasAmostra(false);
const COLUNAS_EXCLUIDOS = colunasAmostra(true);

function TabelaPaginada({
  itens,
  colunas,
  legenda,
  rotuloRegiao,
}: {
  itens: ItemAmostra[];
  colunas: ColunasTabela<ItemAmostra>;
  legenda: string;
  rotuloRegiao: string;
}) {
  const [limite, setLimite] = useState(POR_PAGINA);
  const visiveis = itens.slice(0, limite);
  const restantes = itens.length - visiveis.length;
  return (
    <TabelaDados
      colunas={colunas}
      dados={visiveis}
      idDaLinha={(item) => `${item.numero_controle_pncp}#${item.item}`}
      legenda={`${legenda} Exibindo ${visiveis.length} de ${itens.length}.`}
      rotuloRegiao={rotuloRegiao}
      rodape={
        restantes > 0 ? (
          <Button variant="secondary" size="sm" onClick={() => setLimite((l) => l + POR_PAGINA * 4)}>
            Mostrar mais {Math.min(restantes, POR_PAGINA * 4)} de {restantes} restantes
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">Fim da lista.</p>
        )
      }
    />
  );
}

function Estatistica({ termo, valor, destaque = false }: { termo: string; valor: string; destaque?: boolean }) {
  return (
    <div className={destaque ? "min-w-0 bg-primary/[0.05] px-4 py-3.5" : "min-w-0 bg-surface px-4 py-3.5"}>
      <dt className="text-[0.6875rem] font-semibold uppercase tracking-[0.11em] text-muted-foreground">{termo}</dt>
      <dd
        className={
          destaque
            ? "mt-1.5 font-display text-xl font-bold tabular-nums text-primary"
            : "mt-1.5 text-sm font-medium tabular-nums"
        }
      >
        {valor}
      </dd>
    </div>
  );
}

/**
 * Um grupo por unidade normalizada (unidades nunca se misturam): estatísticas dos valores
 * mantidos, alertas de amostra insuficiente e a amostra separada entre mantidos e excluídos
 * (outliers, com a justificativa calculada pela API).
 */
export function GrupoDePrecos({ grupo, indice }: { grupo: GrupoPrecos; indice: number }) {
  const id = useId();
  const unidade = grupo.unidade ?? "Unidade não informada";
  const mantidos = grupo.amostra.filter((item) => !item.outlier);
  const excluidos = grupo.amostra.filter((item) => item.outlier);
  const e = grupo.estatisticas;

  return (
    <section
      aria-labelledby={`${id}-titulo`}
      className="cartao-superficie space-y-5 p-5 sm:p-6"
      data-testid={`grupo-precos-${indice}`}
    >
      <header className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h3 id={`${id}-titulo`} className="text-base font-semibold leading-6">
            {grupo.unidade ? (
              <>
                Unidade: <span className="break-words">{grupo.unidade}</span>
              </>
            ) : (
              "Unidade de medida não informada"
            )}
          </h3>
          <p className="text-sm text-muted-foreground">
            {formatarInteiro(grupo.mantidos)} de {formatarInteiro(grupo.total)}{" "}
            {grupo.total === 1 ? "valor mantido" : "valores mantidos"}
            {excluidos.length > 0
              ? ` · ${formatarInteiro(excluidos.length)} ${excluidos.length === 1 ? "excluído" : "excluídos"} como outlier`
              : " · nenhum outlier excluído"}
          </p>
        </div>
        {grupo.suficiente ? (
          <Badge variant="sucesso">
            <CircleCheck aria-hidden="true" />
            Amostra suficiente
          </Badge>
        ) : (
          <Badge variant="aviso">
            <TriangleAlert aria-hidden="true" />
            Amostra insuficiente
          </Badge>
        )}
      </header>

      {grupo.alertas.length > 0 ? (
        <Alert variant="aviso" titulo="Alertas da amostra">
          <ul className="list-disc space-y-1 pl-5">
            {grupo.alertas.map((alerta) => (
              <li key={alerta}>{alerta}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {e ? (
        <div className="space-y-2">
          <h4 className="text-sm font-semibold">
            Estatísticas dos valores mantidos{grupo.suficiente ? "" : " (apenas informativas)"}
          </h4>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-4 xl:grid-cols-7 [&>*:first-child]:col-span-2 xl:[&>*:first-child]:col-span-1">
            <Estatistica termo="Mediana" valor={formatarPrecoUnitario(e.mediana)} destaque />
            <Estatistica termo="Média" valor={formatarPrecoUnitario(e.media)} />
            <Estatistica termo="Mínimo" valor={formatarPrecoUnitario(e.minimo)} />
            <Estatistica termo="1º quartil" valor={formatarPrecoUnitario(e.q1)} />
            <Estatistica termo="3º quartil" valor={formatarPrecoUnitario(e.q3)} />
            <Estatistica termo="Máximo" valor={formatarPrecoUnitario(e.maximo)} />
            <Estatistica termo="Valores (n)" valor={formatarInteiro(e.n)} />
          </dl>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Sem estatísticas: nenhum valor comparável foi mantido neste grupo.
        </p>
      )}

      {mantidos.length > 0 ? (
        <TabelaPaginada
          itens={mantidos}
          colunas={COLUNAS_MANTIDOS}
          legenda={`Amostra mantida — unidade ${unidade}: valores unitários ESTIMADOS informados no PNCP (não são preços contratados). Horários de Brasília.`}
          rotuloRegiao={`Amostra mantida da unidade ${unidade} (role horizontalmente para ver todas as colunas)`}
        />
      ) : null}

      {excluidos.length > 0 ? (
        <div className="space-y-2">
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <CircleSlash className="size-4 text-muted-foreground" aria-hidden="true" />
            Excluídos da estatística (outliers)
          </h4>
          <TabelaPaginada
            itens={excluidos}
            colunas={COLUNAS_EXCLUIDOS}
            legenda={`Valores excluídos da unidade ${unidade} pelo critério Q1 − 1,5·IQR / Q3 + 1,5·IQR, com a justificativa calculada pela API.`}
            rotuloRegiao={`Valores excluídos da unidade ${unidade} (role horizontalmente para ver todas as colunas)`}
          />
        </div>
      ) : null}
    </section>
  );
}
