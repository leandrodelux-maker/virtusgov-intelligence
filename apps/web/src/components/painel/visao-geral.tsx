"use client";

import { ArrowRight, Cable, MapPin, Radar, ShieldAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { CarregandoBloco, EstadoErro } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { ValorMonetario } from "@/components/dados/valor";
import { CabecalhoPagina, Secao } from "@/components/shell/cabecalho-pagina";
import { useSessaoAtiva } from "@/components/shell/contexto";
import { useAnoSelecionado } from "@/components/shell/seletor-exercicio";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { rotuloPapel, rotuloTipoOrganizacao, ROTAS } from "@/lib/auth";
import {
  FONTE_CGU,
  FONTE_IBGE,
  rotuloStatusFonte,
  useIntegracoes,
  useVisaoGeral,
  type Integracao,
  type VisaoGeral as DadosVisaoGeral,
} from "@/lib/consultas";
import { comAno } from "@/lib/exercicio";
import { formatarCnpj, formatarInstante, formatarInteiro } from "@/lib/formatacao";
import { cn } from "@/lib/utils";

const linkClasse = "font-medium text-primary underline-offset-4 hover:underline";

/** Variante do selo de status de uma fonte do catálogo. */
export function varianteStatusFonte(status: string) {
  if (status === "ativo") return "sucesso" as const;
  if (status === "desativado") return "erro" as const;
  return "aviso" as const;
}

function Celula({
  termo,
  valor,
  children,
}: {
  termo: string;
  valor: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="min-w-0 bg-surface px-4 py-4 sm:px-5">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {termo}
      </dt>
      <dd className="mt-2 text-2xl font-semibold leading-8 tracking-tight tabular-nums">{valor}</dd>
      {children ? <dd className="mt-1 text-xs leading-5 text-muted-foreground">{children}</dd> : null}
    </div>
  );
}

function StatusFonte({ fonte }: { fonte: Integracao | undefined }) {
  if (!fonte) return null;
  return (
    <Badge variant={varianteStatusFonte(fonte.status)}>
      Integração: {rotuloStatusFonte(fonte.status)}
    </Badge>
  );
}

/** Visão geral: somente contagens e somas reais da API (GET /api/v1/visao-geral). */
export function VisaoGeral() {
  const sessao = useSessaoAtiva();
  const ano = useAnoSelecionado();
  const visao = useVisaoGeral();
  const integracoes = useIntegracoes();
  const fontes = integracoes.data ?? [];
  const ibge = fontes.find((f) => f.codigo === FONTE_IBGE);
  const cgu = fontes.find((f) => f.codigo === FONTE_CGU);

  const organizacaoSessao =
    sessao.organizacoes.find((o) => o.id === sessao.organizacao_ativa) ?? null;
  const org = visao.data?.organizacao ?? null;

  return (
    <div className="space-y-8">
      <CabecalhoPagina
        secao="Visão geral"
        titulo={organizacaoSessao?.nome ?? "Nenhuma organização ativa"}
        descricao={
          organizacaoSessao ? (
            <p className="flex flex-wrap gap-x-2 gap-y-1">
              <span>{rotuloTipoOrganizacao(organizacaoSessao.tipo)}</span>
              {org?.cnpj ? <span>· CNPJ {formatarCnpj(org.cnpj)}</span> : null}
              {org?.municipio ? (
                <span>
                  ·{" "}
                  <Link href={`/municipios/${org.municipio.codigo_ibge}`} className={linkClasse}>
                    {org.municipio.nome} — {org.municipio.uf}
                  </Link>
                </span>
              ) : null}
              <span>· Você atua como {rotuloPapel(sessao.papel)}</span>
            </p>
          ) : (
            "Selecione uma organização para ver os dados vinculados a ela."
          )
        }
      />

      {!sessao.usuario.mfa_ativo ? (
        <Alert variant="aviso" titulo="Verificação em duas etapas não configurada">
          Proteja a sua conta com um aplicativo autenticador.{" "}
          <Link href={ROTAS.configurarMfa} className={linkClasse}>
            Configurar agora
          </Link>
        </Alert>
      ) : null}

      {!sessao.organizacao_ativa ? (
        <Alert variant="info" titulo="Organização não selecionada">
          {sessao.organizacoes.length > 0 ? (
            <>
              Selecione a organização em que deseja trabalhar.{" "}
              <Link href={ROTAS.selecionarOrganizacao} className={linkClasse}>
                Selecionar organização
              </Link>
            </>
          ) : (
            "A sua conta ainda não está vinculada a uma organização ativa. Peça ao administrador da sua organização que envie um convite para o seu e-mail."
          )}
        </Alert>
      ) : null}

      {visao.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <CarregandoBloco rotulo="Carregando a visão geral…" />
          <CarregandoBloco />
          <CarregandoBloco />
          <CarregandoBloco />
        </div>
      ) : visao.isError ? (
        <EstadoErro
          erro={visao.error}
          aoTentarNovamente={() => visao.refetch()}
          tentando={visao.isFetching}
        />
      ) : (
        <Conteudo
          dados={visao.data}
          ibge={ibge}
          cgu={cgu}
          integracoesComErro={integracoes.isError}
          ano={ano}
        />
      )}
    </div>
  );
}

function Conteudo({
  dados,
  ibge,
  cgu,
  integracoesComErro,
  ano,
}: {
  dados: DadosVisaoGeral;
  ibge: Integracao | undefined;
  cgu: Integracao | undefined;
  integracoesComErro: boolean;
  ano: number | null;
}) {
  const { dados_publicos: publicos, fontes, emendas_da_organizacao: emendasOrg, organizacao } =
    dados;
  const cguInativa = cgu ? cgu.status !== "ativo" : false;

  return (
    <>
      <Secao
        id="base-titulo"
        titulo="Base de dados públicos"
        descricao="Contagens reais da base consolidada da plataforma (não são estimativas)."
      >
        <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 lg:grid-cols-4">
          <Celula termo="Municípios" valor={formatarInteiro(publicos.municipios)}>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{ibge?.nome ?? "IBGE"}</span>
              <StatusFonte fonte={ibge} />
            </span>
          </Celula>
          <Celula termo="Unidades da Federação" valor={formatarInteiro(publicos.ufs)}>
            {ibge?.nome ?? "IBGE"}
          </Celula>
          <Celula termo="Emendas na base" valor={formatarInteiro(publicos.emendas)}>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{cgu?.nome ?? "CGU"}</span>
              <StatusFonte fonte={cgu} />
            </span>
          </Celula>
          <Celula
            termo="Documentos financeiros"
            valor={formatarInteiro(publicos.documentos_financeiros)}
          >
            Empenhos, liquidações e pagamentos · {cgu?.nome ?? "CGU"}
          </Celula>
        </dl>
        <div className="space-y-1">
          <NotaFonte
            fonte={ibge?.nome ?? "IBGE — Localidades"}
            atualizadoEm={ibge?.ultima_sincronizacao_sucesso ?? null}
            rotuloAtualizacao="Última sincronização"
            cobertura="todos os municípios e UFs publicados pelo IBGE"
          />
          <NotaFonte
            fonte={cgu?.nome ?? "CGU — API do Portal da Transparência"}
            atualizadoEm={cgu?.ultima_sincronizacao_sucesso ?? null}
            rotuloAtualizacao="Última sincronização"
            cobertura={
              publicos.emendas > 0
                ? "emendas sincronizadas na base consolidada"
                : "nenhuma emenda sincronizada até o momento"
            }
          />
          {integracoesComErro ? (
            <p className="text-xs text-muted-foreground">
              Não foi possível consultar o status das integrações agora.
            </p>
          ) : null}
        </div>
      </Secao>

      <Secao
        id="fontes-titulo"
        titulo="Fontes de dados"
        descricao="Situação do catálogo de fontes oficiais."
        acoes={
          <Link href="/integracoes" className={cn(linkClasse, "inline-flex items-center gap-1 text-sm")}>
            Abrir central de integrações <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        }
      >
        <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-3">
          <Celula termo="Fontes ativas" valor={`${formatarInteiro(fontes.ativas)} de ${formatarInteiro(fontes.total)}`}>
            Contrato verificado e sincronização habilitada
          </Celula>
          <Celula termo="Não verificadas" valor={formatarInteiro(fontes.nao_verificadas)}>
            Aguardando validação do contrato oficial ou credencial
          </Celula>
          <Celula
            termo="Última sincronização"
            valor={
              fontes.ultima_sincronizacao ? (
                <time dateTime={fontes.ultima_sincronizacao} className="text-lg">
                  {formatarInstante(fontes.ultima_sincronizacao)}
                </time>
              ) : (
                <span className="text-lg text-muted-foreground">Nenhuma</span>
              )
            }
          >
            Execução concluída com sucesso mais recente (horário de Brasília)
          </Celula>
        </dl>
      </Secao>

      <Secao
        id="emendas-org-titulo"
        titulo="Emendas favorecidas à organização"
        descricao={
          <>
            Valores por fase, somados sobre documentos distintos favorecidos ao CNPJ da organização.
            As fases não são somadas entre si e o saldo não é inferido a partir de pagamentos.
          </>
        }
      >
        {!emendasOrg.disponivel ? (
          <Alert variant="info" titulo="Valores indisponíveis para esta organização">
            {emendasOrg.motivo ?? "Os valores não estão disponíveis."}
          </Alert>
        ) : (
          <div className="space-y-3">
            <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 lg:grid-cols-5 sm:max-lg:[&>*:last-child:nth-child(odd)]:col-span-2">
              <Celula termo="Emendas vinculadas" valor={formatarInteiro(emendasOrg.emendas)} />
              <Celula termo="Documentos" valor={formatarInteiro(emendasOrg.documentos)} />
              <Celula termo="Empenhado" valor={<ValorMonetario valor={emendasOrg.empenhado} className="text-xl" />} />
              <Celula termo="Liquidado" valor={<ValorMonetario valor={emendasOrg.liquidado} className="text-xl" />} />
              <Celula termo="Pago" valor={<ValorMonetario valor={emendasOrg.pago} className="text-xl" />} />
            </dl>
            {emendasOrg.documentos === 0 ? (
              <Alert variant="info" titulo="Nenhum documento financeiro favorecido a este CNPJ na base">
                {cguInativa && cgu ? (
                  <>
                    A integração “{cgu.nome}” está com status “{rotuloStatusFonte(cgu.status)}”:
                    os documentos da CGU ainda não foram sincronizados. Os valores aparecerão aqui
                    depois da ativação e da primeira sincronização.
                  </>
                ) : (
                  "A base consolidada não tem documentos favorecidos a este CNPJ até o momento."
                )}
              </Alert>
            ) : null}
            <NotaFonte
              fonte={cgu?.nome ?? "CGU — API do Portal da Transparência"}
              atualizadoEm={cgu?.ultima_sincronizacao_sucesso ?? null}
              rotuloAtualizacao="Última sincronização"
              cobertura={organizacao?.cnpj ? `favorecido CNPJ ${formatarCnpj(organizacao.cnpj)}` : undefined}
            />
          </div>
        )}
      </Secao>

      <Secao id="atalhos-titulo" titulo="Atalhos">
        <ul className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 lg:grid-cols-3 sm:max-lg:[&>*:last-child:nth-child(odd)]:col-span-2">
          {organizacao?.cnpj ? (
            <Atalho
              href={comAno(`/emendas?cnpj=${encodeURIComponent(organizacao.cnpj)}`, ano)}
              icone={<Radar aria-hidden="true" />}
              titulo="Emendas favorecidas à organização"
              descricao="Radar filtrado pelo CNPJ da organização"
            />
          ) : (
            <Atalho
              href={comAno("/emendas", ano)}
              icone={<Radar aria-hidden="true" />}
              titulo="Radar de emendas"
              descricao="Filtros, exportação e buscas salvas"
            />
          )}
          {organizacao?.municipio ? (
            <Atalho
              href={`/municipios/${organizacao.municipio.codigo_ibge}`}
              icone={<MapPin aria-hidden="true" />}
              titulo={`${organizacao.municipio.nome} — ${organizacao.municipio.uf}`}
              descricao={`Município da organização · IBGE ${organizacao.municipio.codigo_ibge}`}
            />
          ) : (
            <Atalho
              href="/municipios"
              icone={<MapPin aria-hidden="true" />}
              titulo="Municípios"
              descricao="Busca por nome e UF na base do IBGE"
            />
          )}
          <Atalho
            href="/integracoes"
            icone={cguInativa ? <ShieldAlert aria-hidden="true" /> : <Cable aria-hidden="true" />}
            titulo="Central de integrações"
            descricao="Status, cobertura e execuções das fontes oficiais"
          />
        </ul>
      </Secao>
    </>
  );
}

function Atalho({
  href,
  icone,
  titulo,
  descricao,
}: {
  href: string;
  icone: ReactNode;
  titulo: string;
  descricao: string;
}) {
  return (
    <li className="bg-surface">
      <Link
        href={href}
        className="group flex h-full items-start gap-3 px-4 py-4 hover:bg-surface-muted focus-visible:-outline-offset-2 sm:px-5 [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-primary"
      >
        {icone}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium group-hover:underline group-hover:underline-offset-4">
            {titulo}
          </span>
          <span className="block text-xs leading-5 text-muted-foreground">{descricao}</span>
        </span>
        <ArrowRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}
