"use client";

import type { ReactNode } from "react";

import { EstadoErro } from "@/components/dados/estados";
import { Dialogo } from "@/components/ui/dialogo";
import { LinkExterno } from "@/components/ui/link-externo";
import { Skeleton } from "@/components/ui/skeleton";
import {
  rotuloAutenticacao,
  useExecucoes,
  type Integracao,
} from "@/lib/consultas";
import { formatarInstante, formatarInteiro, NAO_INFORMADO } from "@/lib/formatacao";

import { StatusExecucao, StatusFonte } from "./rotulos";

function hostDe(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function Item({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{termo}</dt>
      <dd className="break-words text-sm">{children}</dd>
    </div>
  );
}

/** Gaveta com os detalhes da fonte e o histórico de execuções (GET .../execucoes). */
export function HistoricoExecucoes({
  integracao,
  aoFechar,
}: {
  integracao: Integracao | null;
  aoFechar: () => void;
}) {
  return (
    <Dialogo
      aberto={integracao !== null}
      aoFechar={aoFechar}
      titulo={integracao?.nome ?? "Integração"}
      descricao={integracao?.orgao}
      posicao="direita"
    >
      {integracao ? <Conteudo integracao={integracao} /> : null}
    </Dialogo>
  );
}

function Conteudo({ integracao }: { integracao: Integracao }) {
  const execucoes = useExecucoes(integracao.codigo);
  const lista = execucoes.data ?? [];

  return (
    <div className="space-y-6 px-5 py-5">
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Item termo="Status">
          <StatusFonte status={integracao.status} />
        </Item>
        <Item termo="Autenticação">{rotuloAutenticacao(integracao.autenticacao)}</Item>
        <Item termo="Contrato verificado em">
          {integracao.contrato_verificado_em
            ? formatarInstante(integracao.contrato_verificado_em)
            : "Não verificado"}
        </Item>
        <Item termo="Última sincronização com sucesso">
          {integracao.ultima_sincronizacao_sucesso
            ? formatarInstante(integracao.ultima_sincronizacao_sucesso)
            : "Nenhuma"}
        </Item>
        <Item termo="Código da fonte">
          <code className="text-xs">{integracao.codigo}</code>
        </Item>
        <Item termo="Documentação oficial">
          <LinkExterno href={integracao.documentacao} className="break-all">
            {hostDe(integracao.documentacao)}
          </LinkExterno>
        </Item>
        {integracao.observacoes ? (
          <div className="sm:col-span-2">
            <Item termo="Observações do catálogo">{integracao.observacoes}</Item>
          </div>
        ) : null}
      </dl>

      <section aria-labelledby="historico-titulo" className="space-y-3">
        <h3 id="historico-titulo" className="text-sm font-semibold">
          Histórico de execuções
        </h3>
        {execucoes.isPending ? (
          <div role="status" className="space-y-2">
            <span className="sr-only">Carregando o histórico…</span>
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : execucoes.isError ? (
          <EstadoErro
            erro={execucoes.error}
            aoTentarNovamente={() => execucoes.refetch()}
            tentando={execucoes.isFetching}
          />
        ) : lista.length === 0 ? (
          <p className="rounded-md border border-dashed border-input px-4 py-6 text-center text-sm text-muted-foreground">
            Nenhuma execução registrada para esta fonte.
          </p>
        ) : (
          <div className="overflow-hidden rounded-md border">
            {/* legenda visível fora da área rolável (a <caption> oculta nomeia a tabela) */}
            <p aria-hidden="true" className="border-b px-3 py-2 text-left text-xs text-muted-foreground">
              Últimas {lista.length} execuções, da mais recente para a mais antiga (horário de Brasília).
            </p>
          <div
            role="region"
            aria-label="Histórico de execuções (role horizontalmente para ver todas as colunas)"
            tabIndex={0}
            className="sombra-rolagem-x overflow-x-auto focus-visible:outline-offset-[-2px]"
          >
            <table className="w-full text-sm">
              <caption className="sr-only">
                Últimas {lista.length} execuções, da mais recente para a mais antiga (horário de
                Brasília).
              </caption>
              <thead className="bg-surface-muted/60 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left font-semibold">Iniciada em</th>
                  <th scope="col" className="px-3 py-2 text-left font-semibold">Status</th>
                  <th scope="col" className="px-3 py-2 text-left font-semibold">Conjunto</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Vistos</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Novos</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Alterados</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Inalterados</th>
                  <th scope="col" className="px-3 py-2 text-left font-semibold">Finalizada em</th>
                  <th scope="col" className="px-3 py-2 text-left font-semibold">Erro</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((execucao) => (
                  <tr key={execucao.id} className="border-t align-top">
                    <th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-normal">
                      {formatarInstante(execucao.iniciada_em)}
                    </th>
                    <td className="px-3 py-2">
                      <StatusExecucao status={execucao.status} />
                    </td>
                    <td className="px-3 py-2 text-xs">{execucao.conjunto}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatarInteiro(execucao.vistos)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatarInteiro(execucao.novos)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatarInteiro(execucao.alterados)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatarInteiro(execucao.inalterados)}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {execucao.finalizada_em ? formatarInstante(execucao.finalizada_em) : NAO_INFORMADO}
                    </td>
                    <td className="min-w-48 px-3 py-2 text-xs text-danger">
                      {execucao.erro ?? <span className="text-muted-foreground">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        )}
      </section>
    </div>
  );
}
