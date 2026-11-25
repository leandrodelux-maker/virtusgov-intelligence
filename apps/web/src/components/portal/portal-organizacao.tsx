"use client";

import { ArrowLeft, FileText, SearchX } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { HashVerificavel } from "@/components/dados/hash";
import { ProjecaoPublicada } from "@/components/publicacoes/projecao-publicada";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { ErroApi } from "@/lib/api";
import { urlLogoPublica, usePortalPublico, type PortalOrganizacao as Portal } from "@/lib/conta";
import { formatarInstante } from "@/lib/formatacao";
import { avaliarCor, COR_HEX, COR_PADRAO_MARCA, rotuloTipo, slugValido } from "@/lib/regras-saas";

const TIPOS_PUBLICACAO: Record<string, string> = { dossie_resumo: "Resumo de dossiê" };

function NaoEncontrado({ titulo, children, voltar }: { titulo: string; children: ReactNode; voltar?: string }) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{titulo}</h1>
      <EstadoVazio
        icone={SearchX}
        titulo={titulo}
        acao={
          voltar ? (
            <Link href={voltar} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <ArrowLeft aria-hidden="true" />
              Voltar às publicações
            </Link>
          ) : null
        }
      >
        {children}
      </EstadoVazio>
    </div>
  );
}

/** Cabeçalho com a identidade da organização: cor da marca com texto sempre legível (≥ 4,5:1). */
function CabecalhoOrganizacao({ portal, slug }: { portal: Portal; slug: string }) {
  const [logoVisivel, setLogoVisivel] = useState(true);
  const cor = portal.cor_primaria && COR_HEX.test(portal.cor_primaria) ? portal.cor_primaria : COR_PADRAO_MARCA;
  const texto = avaliarCor(cor)?.textoLegivel ?? "#ffffff";
  return (
    <header
      className="flex flex-wrap items-center gap-5 rounded-2xl p-6 shadow-[var(--shadow-card)] sm:p-7"
      style={{ backgroundColor: cor, color: texto }}
    >
      {portal.tem_logo && logoVisivel ? (
        // logo servida pela própria origem (/api/v1/publico/{slug}/logo), compatível com a CSP
        // eslint-disable-next-line @next/next/no-img-element -- imagem da API (mesma origem), sem otimização do Next
        <img
          src={urlLogoPublica(slug)}
          alt={`Logo de ${portal.nome}`}
          className="max-h-16 max-w-[10rem] rounded-xl bg-white object-contain p-2 shadow-xs"
          onError={() => setLogoVisivel(false)}
        />
      ) : null}
      <div className="min-w-0 space-y-1">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.15em] opacity-85">{rotuloTipo(portal.tipo)}</p>
        <h1 className="font-display text-2xl font-bold leading-tight tracking-[-0.025em] text-balance break-words sm:text-[1.75rem]">
          {portal.nome}
        </h1>
        {portal.municipio_ibge ? <p className="font-mono text-xs opacity-85">Município (código IBGE): {portal.municipio_ibge}</p> : null}
      </div>
    </header>
  );
}

/**
 * Portal público da organização (GET /api/v1/publico/{slug}, sem login): nome, cor e logo,
 * aviso de que documentos privados não são publicados, lista de resumos aprovados e o detalhe
 * de cada projeção. Endereço inexistente (ou identificador inválido) → página "não encontrado".
 * `inicial`: a mesma leitura feita no servidor (P36), para o conteúdo já vir no HTML indexável;
 * sem ela (API indisponível no servidor), o navegador consulta normalmente.
 */
export function PortalOrganizacao({
  slug,
  publicacaoId,
  inicial,
}: {
  slug: string;
  publicacaoId?: string;
  inicial?: { portal: Portal; consultadoEm: number };
}) {
  const valido = slugValido(slug);
  const portal = usePortalPublico(slug, valido, inicial);
  const base = `/portal/${encodeURIComponent(slug)}`;

  const inexistente =
    !valido || (portal.error instanceof ErroApi && (portal.error.status === 404 || portal.error.status === 422));
  if (inexistente) {
    return (
      <NaoEncontrado titulo="Portal não encontrado">
        <p>Não há portal público neste endereço. Confira o endereço recebido da organização.</p>
      </NaoEncontrado>
    );
  }
  if (portal.isPending) {
    return (
      <div role="status" className="space-y-4">
        <span className="sr-only">Carregando o portal…</span>
        <CarregandoBloco />
        <CarregandoBloco />
      </div>
    );
  }
  if (portal.isError && !portal.data) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">Portal público</h1>
        <EstadoErro erro={portal.error} aoTentarNovamente={() => portal.refetch()} tentando={portal.isFetching} />
      </div>
    );
  }

  const dados = portal.data;
  const fonte = (
    <NotaFonte
      fonte={`resumos publicados por ${dados.nome} no VirtusGov`}
      atualizadoEm={new Date(portal.dataUpdatedAt).toISOString()}
      rotuloAtualizacao="Consultado em"
      cobertura="somente publicações aprovadas e não retiradas (até 100 mais recentes)"
    />
  );

  if (publicacaoId) {
    const publicacao = dados.publicacoes.find((p) => p.id === publicacaoId);
    return (
      <div className="space-y-6">
        <CabecalhoOrganizacao portal={dados} slug={slug} />
        {publicacao ? (
          <article aria-labelledby="portal-publicacao" className="space-y-5">
            <Link href={base} className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Todas as publicações
            </Link>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {TIPOS_PUBLICACAO[publicacao.tipo] ?? publicacao.tipo}
              </p>
              <h2 id="portal-publicacao" className="text-xl font-semibold leading-tight break-words">
                {publicacao.titulo}
              </h2>
              <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <span>
                  Publicada em <time dateTime={publicacao.publicada_em}>{formatarInstante(publicacao.publicada_em)}</time>
                </span>
                <span className="inline-flex flex-wrap items-center gap-x-2">
                  SHA-256 do conteúdo: <HashVerificavel hash={publicacao.sha256} descricao="do conteúdo publicado" />
                </span>
              </p>
            </div>
            <ProjecaoPublicada projecao={publicacao.projecao} nivelTitulo={3} />
            <Alert variant="info">{dados.aviso}</Alert>
          </article>
        ) : (
          <NaoEncontradoPublicacao voltar={base} />
        )}
        {fonte}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <CabecalhoOrganizacao portal={dados} slug={slug} />
      <Alert variant="info" titulo="Sobre este portal">
        {dados.aviso}
      </Alert>
      <section aria-labelledby="portal-lista" className="space-y-3">
        <h2 id="portal-lista" className="text-base font-semibold">
          Publicações ({dados.publicacoes.length})
        </h2>
        {dados.publicacoes.length === 0 ? (
          <EstadoVazio icone={FileText} titulo="Nenhuma publicação disponível">
            <p>A organização ainda não publicou resumos neste portal.</p>
          </EstadoVazio>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {dados.publicacoes.map((p) => (
              <li key={p.id}>
                <Link
                  href={`${base}/${encodeURIComponent(p.id)}`}
                  className="cartao-superficie block h-full space-y-2 p-5 transition-all hover:border-primary hover:shadow-md"
                >
                  <span className="block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    {TIPOS_PUBLICACAO[p.tipo] ?? p.tipo}
                  </span>
                  <span className="block text-base font-semibold leading-6 text-primary break-words">{p.titulo}</span>
                  <span className="block text-sm text-muted-foreground">
                    Publicada em <time dateTime={p.publicada_em}>{formatarInstante(p.publicada_em)}</time>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {fonte}
    </div>
  );
}

function NaoEncontradoPublicacao({ voltar }: { voltar: string }) {
  return (
    <EstadoVazio
      icone={SearchX}
      titulo="Publicação não encontrada"
      acao={
        <Link href={voltar} className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <ArrowLeft aria-hidden="true" />
          Voltar às publicações
        </Link>
      }
    >
      <p>O resumo não existe, ainda não foi aprovado ou foi retirado do portal pela organização.</p>
    </EstadoVazio>
  );
}
