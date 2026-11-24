"use client";

import { ArrowLeft, FileSearch, Target } from "lucide-react";
import Link from "next/link";
import { useId, type ReactNode } from "react";

import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { ValorMonetario } from "@/components/dados/valor";
import { CabecalhoPagina, Secao } from "@/components/shell/cabecalho-pagina";
import { ErroApi } from "@/lib/api";
import { lerPlanoTrabalho, rotuloSituacaoFonte } from "@/lib/filtros-transferencias";
import { formatarCnpj, formatarData, formatarDecimal, formatarInstante, formatarInteiro, NAO_INFORMADO } from "@/lib/formatacao";
import {
  idPlanoValido,
  usePlanoAcao,
  type ExecutorPlano,
  type MetaPlano,
  type PlanoAcaoDetalhe,
} from "@/lib/transferencias-especiais";

import { RessalvasPlano } from "./consulta-planos";

function Item({ termo, children, largo = false }: { termo: string; children: ReactNode; largo?: boolean }) {
  return (
    <div className={`min-w-0 bg-surface px-4 py-3 sm:px-5${largo ? " sm:col-span-2 xl:col-span-4" : ""}`}>
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{termo}</dt>
      <dd className="mt-1.5 break-words text-sm">{children}</dd>
    </div>
  );
}

function Texto({ valor }: { valor: string | number | null | undefined }) {
  return valor == null || valor === "" ? <span className="text-muted-foreground">{NAO_INFORMADO}</span> : <>{valor}</>;
}

/** Detalhe do plano de ação (GET /api/v1/transferencias-especiais/{plano_id}). */
export function DetalhePlano({ id }: { id: string }) {
  const consulta = usePlanoAcao(id);
  const voltar = (
    <Link
      href="/transferencias-especiais"
      className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Voltar aos planos de ação
    </Link>
  );

  const naoEncontrado =
    idPlanoValido(id) === null ||
    (consulta.error instanceof ErroApi && [404, 422].includes(consulta.error.status));

  if (naoEncontrado) {
    return (
      <div className="space-y-6">
        {voltar}
        <CabecalhoPagina secao="Transferências especiais" titulo="Plano de ação não encontrado" />
        <EstadoVazio icone={FileSearch} titulo="Plano de ação não encontrado">
          <p>O plano solicitado não existe na base consolidada ou o endereço está incorreto.</p>
        </EstadoVazio>
      </div>
    );
  }
  if (consulta.isPending) {
    return (
      <div className="space-y-6">
        {voltar}
        <CarregandoBloco rotulo="Carregando o plano de ação…" />
        <CarregandoBloco />
      </div>
    );
  }
  if (consulta.isError) {
    return (
      <div className="space-y-6">
        {voltar}
        <EstadoErro erro={consulta.error} aoTentarNovamente={() => consulta.refetch()} tentando={consulta.isFetching} />
      </div>
    );
  }
  return (
    <div className="space-y-8">
      {voltar}
      <Conteudo plano={consulta.data} />
    </div>
  );
}

function Conteudo({ plano }: { plano: PlanoAcaoDetalhe }) {
  const trabalho = lerPlanoTrabalho(plano.plano_trabalho);
  const { fonte, coletado_em: coletadoEm, versao } = plano.proveniencia;
  return (
    <>
      <CabecalhoPagina
        secao="Plano de ação · Transferegov"
        titulo={`Plano de ação ${plano.codigo ?? plano.plano_id}`}
        descricao={[plano.beneficiario, plano.uf, plano.ano ? `Ano ${plano.ano}` : null].filter(Boolean).join(" · ")}
      />
      <RessalvasPlano />
      <div className="rounded-md border bg-surface px-4 py-3 sm:px-5">
        <NotaFonte fonte={fonte} atualizadoEm={coletadoEm} rotuloAtualizacao="Coletado em" />
        <p className="mt-1 text-xs text-muted-foreground">
          Versão do registro: {versao ?? NAO_INFORMADO}
          {coletadoEm ? ` · consulta à base consolidada, não à fonte em tempo real (coleta ${formatarInstante(coletadoEm)})` : ""}
        </p>
      </div>

      <Secao id="plano-identificacao" titulo="Identificação">
        <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-4">
          <Item termo="Código do plano">
            <Texto valor={plano.codigo} />
          </Item>
          <Item termo="Emenda">
            <Texto valor={plano.codigo_emenda} />
          </Item>
          <Item termo="Parlamentar">
            <Texto valor={plano.parlamentar} />
          </Item>
          <Item termo="Situação do plano de ação">
            <Texto valor={rotuloSituacaoFonte(plano.situacao)} />
          </Item>
          <Item termo="Beneficiário">
            <Texto valor={plano.beneficiario} />
            {plano.beneficiario_cnpj ? (
              <span className="block text-xs tabular-nums text-muted-foreground">CNPJ {formatarCnpj(plano.beneficiario_cnpj)}</span>
            ) : null}
          </Item>
          <Item termo="UF">
            <Texto valor={plano.uf} />
          </Item>
          <Item termo="Modalidade">
            <Texto valor={plano.modalidade} />
          </Item>
          <Item termo="Programação orçamentária">
            <Texto valor={plano.programacao_orcamentaria} />
          </Item>
          {plano.motivo_impedimento ? (
            <Item termo="Motivo de impedimento" largo>
              {plano.motivo_impedimento}
            </Item>
          ) : null}
        </dl>
      </Secao>

      <Secao
        id="plano-valores"
        titulo="Valores do plano"
        descricao="Custeio e investimento declarados no plano de ação, em reais (BRL). Valor planejado não é valor executado nem saldo."
      >
        <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2">
          <Item termo="Custeio">
            <ValorMonetario valor={plano.custeio} className="text-base font-semibold" />
          </Item>
          <Item termo="Investimento">
            <ValorMonetario valor={plano.investimento} className="text-base font-semibold" />
          </Item>
        </dl>
      </Secao>

      <Secao id="plano-trabalho" titulo="Plano de trabalho">
        {plano.plano_trabalho ? (
          <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-4">
            <Item termo="Situação">
              <Texto valor={rotuloSituacaoFonte(trabalho.situacao)} />
            </Item>
            <Item termo="Início da execução">{trabalho.inicio ? formatarData(trabalho.inicio) : <Texto valor={null} />}</Item>
            <Item termo="Fim da execução">{trabalho.fim ? formatarData(trabalho.fim) : <Texto valor={null} />}</Item>
            <Item termo="Prazo">
              {trabalho.prazoMeses != null ? (
                `${formatarInteiro(trabalho.prazoMeses)} ${trabalho.prazoMeses === 1 ? "mês" : "meses"}`
              ) : (
                <Texto valor={null} />
              )}
            </Item>
            <Item termo="Classificação orçamentária" largo>
              {trabalho.classificacaoOrcamentaria ? (
                <span className="block whitespace-pre-line">{trabalho.classificacaoOrcamentaria}</span>
              ) : (
                <Texto valor={null} />
              )}
            </Item>
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">Plano de trabalho não informado pela fonte.</p>
        )}
      </Secao>

      <Secao
        id="plano-executores"
        titulo="Executores, objeto e metas"
        descricao={`${plano.executores.length} ${plano.executores.length === 1 ? "executor" : "executores"} declarados no plano.`}
      >
        {plano.executores.length === 0 ? (
          <EstadoVazio icone={Target} titulo="Nenhum executor informado">
            <p>A fonte não traz executores, objeto nem metas para este plano.</p>
          </EstadoVazio>
        ) : (
          <ul className="space-y-4">
            {plano.executores.map((executor, indice) => (
              <li key={`${executor.cnpj ?? "sem-cnpj"}-${indice}`}>
                <CartaoExecutor executor={executor} />
              </li>
            ))}
          </ul>
        )}
      </Secao>
    </>
  );
}

function CartaoExecutor({ executor }: { executor: ExecutorPlano }) {
  const idTitulo = useId();
  return (
    <article aria-labelledby={idTitulo} className="space-y-4 rounded-md border bg-surface p-4 sm:p-5">
      <header className="space-y-1">
        <h3 id={idTitulo} className="break-words text-sm font-semibold">
          {executor.nome ?? "Executor sem nome informado"}
        </h3>
        <p className="text-xs tabular-nums text-muted-foreground">
          {executor.cnpj ? `CNPJ ${formatarCnpj(executor.cnpj)}` : "CNPJ não informado"}
        </p>
      </header>
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Objeto</p>
        <p className="break-words text-sm leading-6">{executor.objeto ?? <Texto valor={null} />}</p>
      </div>
      <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2">
        <Item termo="Custeio do executor">
          <ValorMonetario valor={executor.custeio} />
        </Item>
        <Item termo="Investimento do executor">
          <ValorMonetario valor={executor.investimento} />
        </Item>
      </dl>
      <TabelaMetas metas={executor.metas} executor={executor.nome ?? "executor"} />
    </article>
  );
}

function TabelaMetas({ metas, executor }: { metas: MetaPlano[]; executor: string }) {
  if (metas.length === 0) return <p className="text-sm text-muted-foreground">Nenhuma meta informada para este executor.</p>;
  return (
    <div role="region" aria-label={`Metas de ${executor} (role horizontalmente para ver todas as colunas)`} tabIndex={0} className="relative overflow-x-auto rounded-md border">
      <table className="w-full border-collapse text-sm">
        <caption className="border-b px-4 py-2.5 text-left text-xs text-muted-foreground">
          Metas de {executor}: quantidade, prazo e valores da emenda especial em reais (BRL).
        </caption>
        <thead className="bg-surface-muted/60">
          <tr>
            {["Meta", "Descrição", "Quantidade", "Prazo", "Custeio (emenda)", "Investimento (emenda)"].map((titulo, i) => (
              <th
                key={titulo}
                scope="col"
                className={`px-4 py-2 text-xs font-semibold text-muted-foreground ${i >= 4 ? "text-right" : "text-left"}`}
              >
                {titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {metas.map((meta, indice) => (
            <tr key={`${meta.sequencial ?? "x"}-${indice}`} className="border-t align-top">
              <th scope="row" className="whitespace-nowrap px-4 py-2.5 text-left font-medium">
                {meta.nome ?? (meta.sequencial != null ? `Meta ${meta.sequencial}` : NAO_INFORMADO)}
              </th>
              <td className="min-w-56 px-4 py-2.5">{meta.descricao ?? <Texto valor={null} />}</td>
              <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">
                {meta.quantidade != null ? `${formatarDecimal(meta.quantidade)}${meta.unidade ? ` ${meta.unidade}` : ""}` : <Texto valor={null} />}
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">
                {meta.meses != null ? `${formatarInteiro(meta.meses)} ${meta.meses === 1 ? "mês" : "meses"}` : <Texto valor={null} />}
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                <ValorMonetario valor={meta.custeio_emenda} />
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                <ValorMonetario valor={meta.investimento_emenda} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
