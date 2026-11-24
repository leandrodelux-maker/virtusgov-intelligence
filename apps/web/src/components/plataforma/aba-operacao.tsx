"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { CarregandoBloco, EstadoErro } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { Secao } from "@/components/shell/cabecalho-pagina";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatarBytes, formatarInstante, formatarInteiro, formatarUsd, NAO_INFORMADO } from "@/lib/formatacao";
import { useMetricasOperacao } from "@/lib/plataforma";
import {
  contagensPorStatus,
  fontesOperacao,
  indicadoresOperacao,
  maioresTabelas,
  numeroOuNulo,
  rotuloStatusJob,
} from "@/lib/regras-saas";
import { cn } from "@/lib/utils";

function Contagens({
  titulo,
  valores,
  vazio,
  rotulo = (status) => status,
}: {
  titulo: string;
  valores: [string, number][];
  vazio: string;
  /** Rótulo exibido para cada status (padrão: o próprio status, já em português na API). */
  rotulo?: (status: string) => string;
}) {
  return (
    <div className="min-w-0 rounded-md border bg-surface p-4">
      <h3 className="text-sm font-semibold">{titulo}</h3>
      {valores.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{vazio}</p>
      ) : (
        <dl className="mt-2 space-y-1 text-sm">
          {valores.map(([status, n]) => (
            <div key={status} className="flex justify-between gap-3">
              <dt className="break-words text-muted-foreground">{rotulo(status)}</dt>
              <dd className="tabular-nums">{formatarInteiro(n)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function Tabela({ legenda, cabecalhos, linhas }: { legenda: string; cabecalhos: string[]; linhas: ReactNode[][] }) {
  return (
    <div role="region" aria-label={legenda} tabIndex={0} className="relative overflow-x-auto rounded-md border bg-surface">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{legenda}</caption>
        <thead className="bg-surface-muted/60 text-left text-xs text-muted-foreground">
          <tr>
            {cabecalhos.map((c) => (
              <th key={c} scope="col" className="px-3 py-2 font-semibold">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha, i) => (
            <tr key={i} className="border-t">
              {linha.map((celula, j) =>
                j === 0 ? (
                  <th key={j} scope="row" className="px-3 py-2 text-left font-medium break-all">
                    {celula}
                  </th>
                ) : (
                  <td key={j} className="px-3 py-2 tabular-nums">
                    {celula}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const instante = (valor: string | null) =>
  valor ? <time dateTime={valor}>{formatarInstante(valor)}</time> : <span className="text-muted-foreground">Nunca</span>;

/**
 * Métricas de operação (GET /admin/operacao): só contagens e datas, sem conteúdo de tenant.
 * Indicadores acima do limite sugerido pela API ficam destacados com texto (nunca só cor).
 */
export function AbaOperacao() {
  const metricas = useMetricasOperacao();
  if (metricas.isPending) return <CarregandoBloco rotulo="Carregando as métricas de operação…" />;
  if (metricas.isError && !metricas.data) {
    return <EstadoErro erro={metricas.error} aoTentarNovamente={() => metricas.refetch()} tentando={metricas.isFetching} />;
  }
  const { banco, processo_api: processo, limites_sugeridos: limites, gerado_em } = metricas.data;
  const indicadores = indicadoresOperacao(banco, processo, limites);
  const fontes = fontesOperacao(banco.fontes);
  const tabelas = maioresTabelas(banco.maiores_tabelas);
  const tamanho = numeroOuNulo(banco.banco_bytes);
  const amostras = numeroOuNulo(processo.amostras);
  const gastoIa = numeroOuNulo(banco.ia_gasto_mes_usd);
  const alertas = indicadores.filter((i) => i.acimaDoSugerido).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {alertas === 0 ? (
          <p className="text-sm" role="status">
            Nenhum indicador acima do limite sugerido.
          </p>
        ) : (
          <Alert variant="aviso" className="min-w-0 flex-1">
            {alertas === 1
              ? "1 indicador acima do limite sugerido — veja o destaque abaixo."
              : `${alertas} indicadores acima do limite sugerido — veja os destaques abaixo.`}
          </Alert>
        )}
        <Button variant="secondary" size="sm" onClick={() => metricas.refetch()} carregando={metricas.isFetching}>
          {metricas.isFetching ? null : <RefreshCw aria-hidden="true" />}
          Atualizar
        </Button>
      </div>

      <Secao id="operacao-indicadores" titulo="Indicadores">
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {indicadores.map((i) => (
            <li
              key={i.chave}
              className={cn("min-w-0 space-y-1 rounded-md border bg-surface p-4", i.acimaDoSugerido && "border-l-[3px] border-l-danger")}
            >
              <p className="text-sm text-muted-foreground">{i.rotulo}</p>
              <p className="text-2xl font-semibold tabular-nums">
                {i.valor === null ? <span className="text-base font-normal text-muted-foreground">{NAO_INFORMADO}</span> : formatarInteiro(i.valor)}
              </p>
              {i.acimaDoSugerido ? (
                <p className="flex items-center gap-1.5 text-xs font-medium text-danger">
                  <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
                  Acima do limite sugerido
                </p>
              ) : null}
              {i.limite ? <p className="text-xs leading-5 text-muted-foreground">Sugestão: {i.limite}</p> : null}
            </li>
          ))}
          <li className="min-w-0 space-y-1 rounded-md border bg-surface p-4">
            <p className="text-sm text-muted-foreground">Tamanho das tabelas da aplicação</p>
            <p className="text-2xl font-semibold tabular-nums">{formatarBytes(tamanho)}</p>
            <p className="text-xs text-muted-foreground">Inclui índices e TOAST dos schemas da aplicação.</p>
          </li>
          <li className="min-w-0 space-y-1 rounded-md border bg-surface p-4">
            <p className="text-sm text-muted-foreground">Gasto de IA no mês (todas as organizações, calendário UTC)</p>
            <p className="text-2xl font-semibold tabular-nums">{gastoIa === null ? NAO_INFORMADO : formatarUsd(String(gastoIa))}</p>
            <p className="text-xs text-muted-foreground">Dólares americanos (US$).</p>
          </li>
        </ul>
        <p className="text-xs text-muted-foreground">
          Latência p95 calculada sobre {amostras === null ? "amostras não informadas" : `${formatarInteiro(amostras)} ${amostras === 1 ? "amostra" : "amostras"}`} deste
          processo da API (reinicia com o processo).
        </p>
      </Secao>

      <Secao id="operacao-contagens" titulo="Filas e situações">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Contagens
            titulo="Fila de jobs por status"
            valores={contagensPorStatus(banco.fila)}
            vazio="Fila vazia."
            rotulo={rotuloStatusJob}
          />
          <Contagens titulo="Entregas de alerta por status" valores={contagensPorStatus(banco.alertas)} vazio="Nenhuma entrega registrada." />
          <Contagens titulo="Organizações por status" valores={contagensPorStatus(banco.organizacoes)} vazio="Nenhuma organização." />
        </div>
      </Secao>

      <Secao id="operacao-fontes" titulo="Fontes ativas" descricao="Sincronizações das fontes com contrato verificado.">
        {fontes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma fonte ativa informada.</p>
        ) : (
          <Tabela
            legenda="Sincronizações por fonte ativa"
            cabecalhos={["Fonte", "Último sucesso", "Última falha", "Falhas em 24 h"]}
            linhas={fontes.map((f) => [
              <code key="c">{f.codigo}</code>,
              instante(f.ultimaOk),
              instante(f.ultimaFalha),
              <span key="f" className={f.acimaDoSugerido ? "font-semibold text-danger" : undefined}>
                {f.falhas24h === null ? NAO_INFORMADO : formatarInteiro(f.falhas24h)}
                {f.acimaDoSugerido ? " — acima do sugerido" : ""}
              </span>,
            ])}
          />
        )}
      </Secao>

      <Secao id="operacao-tabelas" titulo="Maiores tabelas">
        {tabelas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sem dados de tamanho por tabela.</p>
        ) : (
          <Tabela
            legenda="Dez maiores tabelas da aplicação"
            cabecalhos={["Tabela", "Tamanho"]}
            linhas={tabelas.map((t) => [<code key="t">{t.tabela}</code>, formatarBytes(t.bytes)])}
          />
        )}
      </Secao>

      <NotaFonte
        fonte="métricas do banco (core.metricas_operacao) e do processo da API"
        atualizadoEm={gerado_em}
        rotuloAtualizacao="Gerado em"
        cobertura="somente contagens e datas — nenhum conteúdo de organização"
      />
    </div>
  );
}
