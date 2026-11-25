"use client";

import { ArrowLeft, FileSearch } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { ReactNode } from "react";

import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { ValorMonetario } from "@/components/dados/valor";
import { CabecalhoPagina, Secao } from "@/components/shell/cabecalho-pagina";
import { RessalvasPlano } from "@/components/transferencias/consulta-planos";
import { TabelaPlanos } from "@/components/transferencias/tabela-planos";
import { useAnoSelecionado } from "@/components/shell/seletor-exercicio";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErroApi } from "@/lib/api";
import { useEmenda, type EmendaDetalhe } from "@/lib/consultas";
import { comAno } from "@/lib/exercicio";
import { formatarInstante, NAO_INFORMADO, temValor } from "@/lib/formatacao";

import type { BarraFase } from "./grafico-fases";
import { LinhaDoTempo } from "./linha-do-tempo";
import { RepassesFavorecido } from "./repasses-favorecido";

// ECharts só é baixado quando há valores a desenhar (fora do pacote inicial).
const GraficoFases = dynamic(() => import("./grafico-fases"), {
  ssr: false,
  loading: () => <Skeleton className="h-44 w-full" />,
});

function Item({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3.5 sm:px-5">
      <dt className="text-[0.6875rem] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
        {termo}
      </dt>
      <dd className="mt-1.5 break-words text-sm">{children}</dd>
    </div>
  );
}

function Texto({ valor }: { valor: string | number | null | undefined }) {
  return valor == null || valor === "" ? (
    <span className="text-muted-foreground">{NAO_INFORMADO}</span>
  ) : (
    <>{valor}</>
  );
}

/** Detalhe da emenda (GET /api/v1/emendas/{id}): valores, fases, saldo, linha do tempo e origem. */
export function DetalheEmenda({ id }: { id: string }) {
  const ano = useAnoSelecionado();
  const consulta = useEmenda(id);
  const voltar = (
    <Link
      href={comAno("/emendas", ano)}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Voltar ao radar
    </Link>
  );

  if (consulta.isPending) {
    return (
      <div className="space-y-6">
        {voltar}
        <CarregandoBloco rotulo="Carregando a emenda…" />
        <CarregandoBloco />
      </div>
    );
  }

  if (consulta.isError) {
    const naoEncontrada =
      consulta.error instanceof ErroApi && [404, 422].includes(consulta.error.status);
    return (
      <div className="space-y-6">
        {voltar}
        {naoEncontrada ? (
          <EstadoVazio icone={FileSearch} titulo="Emenda não encontrada">
            <p>
              A emenda solicitada não existe na base consolidada ou o endereço está incorreto.
            </p>
          </EstadoVazio>
        ) : (
          <EstadoErro
            erro={consulta.error}
            aoTentarNovamente={() => consulta.refetch()}
            tentando={consulta.isFetching}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {voltar}
      <Conteudo emenda={consulta.data} />
    </div>
  );
}

function Conteudo({ emenda }: { emenda: EmendaDetalhe }) {
  const { valores_cgu: cgu, valores_por_fase: fases, saldo, proveniencia } = emenda;
  const barras: BarraFase[] = [
    { rotulo: "Empenho", valor: fases.empenho },
    { rotulo: "Liquidação", valor: fases.liquidacao },
    { rotulo: "Pagamento", valor: fases.pagamento },
  ];
  const haValores = barras.some((barra) => temValor(barra.valor));

  return (
    <>
      <CabecalhoPagina
        secao="Detalhe da emenda"
        titulo={`Emenda ${emenda.codigo}`}
        descricao={[emenda.tipo, `Exercício ${emenda.ano}`, emenda.autor]
          .filter(Boolean)
          .join(" · ")}
      />

      <Secao id="identificacao-titulo" titulo="Identificação">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border shadow-[var(--shadow-card)] xl:grid-cols-4">
          <Item termo="Código">
            <span className="font-mono font-medium">{emenda.codigo}</span>
          </Item>
          <Item termo="Número">
            <span className="font-mono">
              <Texto valor={emenda.numero} />
            </span>
          </Item>
          <Item termo="Exercício">{emenda.ano}</Item>
          <Item termo="Autor">
            <Texto valor={emenda.autor} />
          </Item>
          <Item termo="Tipo">
            <Texto valor={emenda.tipo} />
          </Item>
          <Item termo="Localidade do gasto">
            <Texto valor={emenda.localidade_do_gasto} />
          </Item>
          <Item termo="Função">
            <Texto valor={emenda.funcao} />
          </Item>
          <Item termo="Subfunção">
            <Texto valor={emenda.subfuncao} />
          </Item>
        </dl>
      </Secao>

      <Secao
        id="valores-cgu-titulo"
        titulo="Valores informados pela CGU"
        descricao="Totais da emenda segundo a CGU, considerando todas as localidades e favorecidos."
      >
        <dl className="grid gap-px overflow-hidden rounded-xl border bg-border shadow-[var(--shadow-card)] sm:grid-cols-3">
          <Item termo="Empenhado">
            <ValorMonetario valor={cgu.empenhado} className="font-display text-xl font-bold" />
          </Item>
          <Item termo="Liquidado">
            <ValorMonetario valor={cgu.liquidado} className="font-display text-xl font-bold" />
          </Item>
          <Item termo="Pago">
            <ValorMonetario valor={cgu.pago} className="font-display text-xl font-bold" />
          </Item>
          <Item termo="Restos a pagar inscritos">
            <ValorMonetario valor={cgu.restos_inscritos} />
          </Item>
          <Item termo="Restos a pagar cancelados">
            <ValorMonetario valor={cgu.restos_cancelados} />
          </Item>
          <Item termo="Restos a pagar pagos">
            <ValorMonetario valor={cgu.restos_pagos} />
          </Item>
        </dl>
      </Secao>

      <Secao
        id="fases-titulo"
        titulo="Valores por fase dos documentos vinculados"
        descricao={
          fases.documentos === 0 ? (
            <>
              Sem documentos vinculados a esta emenda na base: os valores por fase são ausência de dado, não zero.
              Os repasses por favorecido, quando houver, aparecem abaixo.
            </>
          ) : (
            <>
              Soma de {fases.documentos}{" "}
              {fases.documentos === 1 ? "documento distinto" : "documentos distintos"} por fase.
              Empenho, liquidação e pagamento são etapas sucessivas da mesma despesa: as fases nunca
              são somadas entre si.
            </>
          )
        }
      >
        <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <div className="overflow-hidden rounded-xl border bg-surface shadow-[var(--shadow-card)]">
            <table className="w-full text-sm">
              <caption className="border-b bg-surface-subtle px-4 py-2.5 text-left text-xs text-muted-foreground">
                Valores por fase (alternativa em tabela ao gráfico)
              </caption>
              <thead className="bg-surface-subtle/70">
                <tr>
                  <th scope="col" className="px-4 py-2.5 text-left text-xs font-semibold text-muted-foreground">
                    Fase
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right text-xs font-semibold text-muted-foreground">
                    Valor
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {barras.map((barra) => (
                  <tr key={barra.rotulo}>
                    <th scope="row" className="px-4 py-3 text-left font-medium">
                      {barra.rotulo}
                    </th>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      <ValorMonetario valor={barra.valor} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <figure className="cartao-superficie p-5">
            {haValores ? (
              <GraficoFases fases={barras} />
            ) : (
              <p className="flex h-48 items-center justify-center text-center text-sm text-muted-foreground">
                Sem valores por fase na base para desenhar o gráfico.
              </p>
            )}
            <figcaption className="mt-2 border-t pt-2.5 text-xs text-muted-foreground">
              Gráfico de barras dos valores por fase; os mesmos valores estão na tabela ao lado.
            </figcaption>
          </figure>
        </div>
      </Secao>

      <Secao
        id="repasses-titulo"
        titulo="Repasses por favorecido"
        descricao="Valor recebido por cada favorecido (pessoa jurídica), por mês, segundo o download oficial da CGU."
      >
        <RepassesFavorecido repasses={emenda.repasses_por_favorecido} />
      </Secao>

      <Secao
        id="planos-acao-titulo"
        titulo="Plano de ação (Transferegov)"
        descricao="Planos de ação de transferência especial com o mesmo código desta emenda, declarados pelos entes no Transferegov."
      >
        {emenda.planos_acao_transferegov.length === 0 ? (
          <EstadoVazio icone={FileSearch} titulo="Nenhum plano de ação do Transferegov">
            <p>Não há plano de ação com o código {emenda.codigo} na base consolidada.</p>
          </EstadoVazio>
        ) : (
          <div className="space-y-3">
            <RessalvasPlano />
            <TabelaPlanos
              planos={emenda.planos_acao_transferegov}
              legenda={`Planos de ação vinculados à emenda ${emenda.codigo} (${emenda.planos_acao_transferegov.length}), do mais recente para o mais antigo. Valores em reais (BRL), como declarados no plano.`}
            />
          </div>
        )}
      </Secao>

      <Secao
        id="saldo-titulo"
        titulo="Saldo"
        descricao="Pagamento federal, crédito bancário conciliado e saldo municipal são grandezas distintas."
      >
        <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2">
          <Item termo="Crédito bancário conciliado">
            <ValorMonetario valor={saldo.credito_bancario_conciliado} />
          </Item>
          <Item termo="Saldo municipal">
            <ValorMonetario valor={saldo.saldo_municipal} />
          </Item>
        </dl>
        <Alert variant="info" titulo="Observação">
          {saldo.observacao}
        </Alert>
      </Secao>

      <Secao
        id="linha-tempo-titulo"
        titulo="Linha do tempo dos documentos"
        descricao={`${emenda.documentos.length} ${
          emenda.documentos.length === 1 ? "documento vinculado" : "documentos vinculados"
        }, em ordem de data.`}
      >
        <LinhaDoTempo documentos={emenda.documentos} />
      </Secao>

      <Secao id="proveniencia-titulo" titulo="Proveniência">
        <div className="rounded-md border bg-surface px-4 py-3 sm:px-5">
          <NotaFonte
            fonte={proveniencia.fonte}
            atualizadoEm={proveniencia.coletado_em}
            rotuloAtualizacao="Coletado em"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Versão do registro: {proveniencia.versao ?? NAO_INFORMADO}
            {proveniencia.coletado_em
              ? ` · consulta à base consolidada, não à fonte em tempo real (coleta ${formatarInstante(proveniencia.coletado_em)})`
              : ""}
          </p>
        </div>
        <Link href="/integracoes" className={buttonVariants({ variant: "link", size: "sm" })}>
          Ver status das integrações
        </Link>
      </Secao>
    </>
  );
}
