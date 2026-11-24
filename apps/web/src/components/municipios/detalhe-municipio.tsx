"use client";

import { ArrowLeft, MapPinOff, Radar } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { CabecalhoPagina, Secao } from "@/components/shell/cabecalho-pagina";
import { useAnoSelecionado } from "@/components/shell/seletor-exercicio";
import { buttonVariants } from "@/components/ui/button";
import { ErroApi } from "@/lib/api";
import { useMunicipio } from "@/lib/consultas";
import { comAno } from "@/lib/exercicio";
import { NAO_INFORMADO } from "@/lib/formatacao";

function Item({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3 sm:px-5">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {termo}
      </dt>
      <dd className="mt-1.5 break-words text-sm">
        {children ?? <span className="text-muted-foreground">{NAO_INFORMADO}</span>}
      </dd>
    </div>
  );
}

/** Detalhe de município (GET /api/v1/municipios/{codigo_ibge}). */
export function DetalheMunicipio({ codigo }: { codigo: string }) {
  const ano = useAnoSelecionado();
  const valido = /^\d{7}$/.test(codigo);
  const consulta = useMunicipio(codigo);
  const voltar = (
    <Link
      href="/municipios"
      className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Voltar aos municípios
    </Link>
  );

  if (!valido || (consulta.isError && consulta.error instanceof ErroApi && [404, 422].includes(consulta.error.status))) {
    return (
      <div className="space-y-6">
        {voltar}
        <EstadoVazio icone={MapPinOff} titulo="Município não encontrado">
          <p>O código IBGE informado não corresponde a um município da base consolidada.</p>
        </EstadoVazio>
      </div>
    );
  }

  if (consulta.isPending) {
    return (
      <div className="space-y-6">
        {voltar}
        <CarregandoBloco rotulo="Carregando o município…" />
      </div>
    );
  }

  if (consulta.isError) {
    return (
      <div className="space-y-6">
        {voltar}
        <EstadoErro
          erro={consulta.error}
          aoTentarNovamente={() => consulta.refetch()}
          tentando={consulta.isFetching}
        />
      </div>
    );
  }

  const municipio = consulta.data;
  return (
    <div className="space-y-8">
      {voltar}
      <CabecalhoPagina
        secao="Município"
        titulo={`${municipio.nome} — ${municipio.uf}`}
        descricao={`${municipio.uf_nome} · Código IBGE ${municipio.codigo_ibge}`}
        acoes={
          <Link
            href={comAno(`/emendas?municipio_ibge=${municipio.codigo_ibge}`, ano)}
            className={buttonVariants({ variant: "secondary" })}
          >
            <Radar aria-hidden="true" />
            Emendas com favorecidos no município
          </Link>
        }
      />
      <Secao id="municipio-dados" titulo="Dados territoriais">
        <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 lg:grid-cols-3">
          <Item termo="Código IBGE">
            <span className="tabular-nums">{municipio.codigo_ibge}</span>
          </Item>
          <Item termo="Unidade da Federação">
            {municipio.uf_nome} ({municipio.uf})
          </Item>
          <Item termo="Região geográfica intermediária">{municipio.regiao_intermediaria}</Item>
          <Item termo="Região geográfica imediata">{municipio.regiao_imediata}</Item>
          <Item termo="Microrregião">{municipio.microrregiao}</Item>
          <Item termo="Versão do registro">{municipio.proveniencia.versao}</Item>
        </dl>
        <NotaFonte
          fonte={municipio.proveniencia.fonte}
          atualizadoEm={municipio.proveniencia.coletado_em}
          rotuloAtualizacao="Coletado em"
          documentacao={municipio.proveniencia.url}
        />
      </Secao>
    </div>
  );
}
