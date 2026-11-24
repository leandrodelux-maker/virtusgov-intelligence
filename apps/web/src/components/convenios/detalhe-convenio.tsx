"use client";

import { ArrowLeft, CalendarDays, FileSearch, FolderOpen } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { ValorMonetario } from "@/components/dados/valor";
import { CabecalhoPagina, Secao } from "@/components/shell/cabecalho-pagina";
import { useAnoSelecionado } from "@/components/shell/seletor-exercicio";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { ErroApi } from "@/lib/api";
import { useConvenio, type ConvenioDetalhe, type MarcoConvenio } from "@/lib/convenios";
import { comAno } from "@/lib/exercicio";
import { formatarCnpj, formatarData, NAO_INFORMADO } from "@/lib/formatacao";

import { SeloVigencia } from "./rotulos";

function Item({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3 sm:px-5">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {termo}
      </dt>
      <dd className="mt-1.5 break-words text-sm">{children}</dd>
    </div>
  );
}

function Texto({ valor }: { valor: string | null | undefined }) {
  return valor ? <>{valor}</> : <span className="text-muted-foreground">{NAO_INFORMADO}</span>;
}

/** Detalhe do convênio (GET /api/v1/convenios/{id}): vigência, valores separados e marcos. */
export function DetalheConvenio({ id }: { id: string }) {
  const ano = useAnoSelecionado();
  const consulta = useConvenio(id);
  const voltar = (
    <Link
      href={comAno("/convenios", ano)}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Voltar aos convênios
    </Link>
  );

  if (consulta.isPending) {
    return (
      <div className="space-y-6">
        {voltar}
        <CarregandoBloco rotulo="Carregando o convênio…" />
        <CarregandoBloco />
      </div>
    );
  }

  if (consulta.isError) {
    const naoEncontrado =
      consulta.error instanceof ErroApi && [404, 422].includes(consulta.error.status);
    return (
      <div className="space-y-6">
        {voltar}
        {naoEncontrado ? (
          <EstadoVazio icone={FileSearch} titulo="Convênio não encontrado">
            <p>
              O convênio solicitado não existe na base consolidada ou o endereço está incorreto.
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
      <Conteudo convenio={consulta.data} />
    </div>
  );
}

function Conteudo({ convenio }: { convenio: ConvenioDetalhe }) {
  const titulo = convenio.numero ? `Convênio nº ${convenio.numero}` : `Instrumento ${convenio.id_externo}`;
  return (
    <>
      <CabecalhoPagina
        secao="Detalhe do convênio"
        titulo={titulo}
        descricao={[convenio.tipo_instrumento, convenio.orgao, convenio.situacao]
          .filter(Boolean)
          .join(" · ") || undefined}
      />

      {convenio.datas_inconsistentes ? (
        <Alert variant="aviso" role="alert" titulo="Datas informadas pela fonte são incoerentes">
          O fim da vigência ({formatarData(convenio.vigencia_fim)}) é anterior ao início (
          {formatarData(convenio.vigencia_inicio)}) segundo a fonte. A contagem de dias até o fim
          não é confiável até a correção na origem.
        </Alert>
      ) : null}

      <Secao id="convenio-identificacao-titulo" titulo="Identificação">
        <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-4">
          <Item termo="Número">
            <Texto valor={convenio.numero} />
          </Item>
          <Item termo="Identificador na fonte">{convenio.id_externo}</Item>
          <Item termo="Tipo de instrumento">
            <Texto valor={convenio.tipo_instrumento} />
          </Item>
          <Item termo="Situação">
            <Texto valor={convenio.situacao} />
          </Item>
          <Item termo="Convenente">
            <Texto valor={convenio.convenente_nome} />
            {convenio.convenente_documento ? (
              <span className="block text-xs tabular-nums text-muted-foreground">
                {formatarCnpj(convenio.convenente_documento)}
              </span>
            ) : null}
          </Item>
          <Item termo="Município / UF">
            {convenio.municipio_ibge ? (
              <Link
                href={`/municipios/${convenio.municipio_ibge}`}
                className="text-primary underline-offset-4 hover:underline"
              >
                IBGE {convenio.municipio_ibge}
              </Link>
            ) : (
              <span className="text-muted-foreground">{NAO_INFORMADO}</span>
            )}
            <span className="block text-xs text-muted-foreground">
              {convenio.uf ?? "UF não informada"}
            </span>
          </Item>
          <Item termo="Órgão concedente">
            <Texto valor={convenio.orgao} />
          </Item>
          <Item termo="Unidade gestora">
            <Texto valor={convenio.unidade_gestora} />
          </Item>
          <Item termo="Função">
            <Texto valor={convenio.funcao} />
          </Item>
          <Item termo="Subfunção">
            <Texto valor={convenio.subfuncao} />
          </Item>
          <Item termo="Processo">
            <Texto valor={convenio.processo} />
          </Item>
          <Item termo="Vigência">
            {formatarData(convenio.vigencia_inicio)} a {formatarData(convenio.vigencia_fim)}
            <span className="mt-1.5 block">
              <SeloVigencia
                dias={convenio.dias_para_fim_vigencia}
                inconsistentes={convenio.datas_inconsistentes}
              />
            </span>
          </Item>
        </dl>
        <div className="rounded-md border bg-surface px-4 py-3 sm:px-5">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Objeto
          </p>
          <p className="mt-1.5 whitespace-pre-line break-words text-sm leading-6">
            <Texto valor={convenio.objeto} />
          </p>
        </div>
      </Secao>

      <Secao
        id="convenio-valores-titulo"
        titulo="Valores informados pela fonte"
        descricao="Valor total, valor liberado e contrapartida são grandezas distintas: não se somam nem indicam saldo."
      >
        <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-4">
          <Item termo="Valor total">
            <ValorMonetario valor={convenio.valor_total} className="text-base font-semibold" />
          </Item>
          <Item termo="Valor liberado (União)">
            <ValorMonetario valor={convenio.valor_liberado} className="text-base font-semibold" />
          </Item>
          <Item termo="Contrapartida">
            <ValorMonetario valor={convenio.valor_contrapartida} className="text-base font-semibold" />
          </Item>
          <Item termo="Última liberação">
            <ValorMonetario valor={convenio.ultima_liberacao_valor} />
          </Item>
        </dl>
        <Alert variant="info" titulo="Pagamento federal não é execução local">
          {convenio.observacao}
        </Alert>
        <Link href="/dossies" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <FolderOpen aria-hidden="true" />
          Acompanhar a execução local nos dossiês
        </Link>
      </Secao>

      <Secao
        id="convenio-marcos-titulo"
        titulo="Marcos do instrumento"
        descricao="Datas informadas pela fonte (publicação, vigência, última liberação e conclusão), em ordem cronológica."
      >
        <Marcos marcos={convenio.marcos} />
      </Secao>

      <Secao id="convenio-proveniencia-titulo" titulo="Proveniência">
        <div className="rounded-md border bg-surface px-4 py-3 sm:px-5">
          <NotaFonte fonte={convenio.fonte} atualizadoEm={convenio.coletado_em} rotuloAtualizacao="Coletado em" />
          <p className="mt-1 text-xs text-muted-foreground">
            Consulta à base consolidada, não à fonte em tempo real.
          </p>
        </div>
        <Link href="/integracoes" className={buttonVariants({ variant: "link", size: "sm" })}>
          Ver status das integrações
        </Link>
      </Secao>
    </>
  );
}

function Marcos({ marcos }: { marcos: MarcoConvenio[] }) {
  if (marcos.length === 0) {
    return (
      <EstadoVazio icone={CalendarDays} titulo="Nenhum marco com data informada pela fonte">
        <p>Os marcos aparecem quando a fonte informa as datas do instrumento.</p>
      </EstadoVazio>
    );
  }
  return (
    <ol className="relative space-y-3 border-l border-border pl-5 sm:pl-6">
      {marcos.map((marco) => (
        <li key={`${marco.evento}-${marco.data}`} className="relative">
          <span
            aria-hidden="true"
            className="absolute -left-[1.6rem] top-3.5 size-2.5 rounded-full border-2 border-surface bg-primary ring-1 ring-primary sm:-left-[1.85rem]"
          />
          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border bg-surface px-4 py-2.5">
            <span className="text-sm font-medium">{marco.evento}</span>
            <time dateTime={marco.data} className="text-sm tabular-nums text-muted-foreground">
              {formatarData(marco.data)}
            </time>
          </div>
        </li>
      ))}
    </ol>
  );
}
