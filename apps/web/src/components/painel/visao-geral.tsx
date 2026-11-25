"use client";

import {
  ArrowRight,
  Cable,
  CheckCircle2,
  Clock,
  Database,
  FileText,
  FolderKanban,
  Landmark,
  MapPin,
  Radar,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import dynamic from "next/dynamic";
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
import { buttonVariants } from "@/components/ui/button";
import { CartaoAnalitico } from "@/components/ui/cartao-analitico";
import { IndicadorFinanceiro } from "@/components/ui/indicador-financeiro";
import { Skeleton } from "@/components/ui/skeleton";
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
import { formatarCnpj, formatarInstante, formatarInteiro, temValor } from "@/lib/formatacao";
import { cn } from "@/lib/utils";

const GraficoFases = dynamic(() => import("@/components/emendas/grafico-fases"), {
  ssr: false,
  loading: () => <Skeleton className="h-48 w-full rounded-lg" />,
});

const linkClasse = "font-medium text-primary underline-offset-4 hover:underline";

/** Variante do selo de status de uma fonte do catálogo. */
export function varianteStatusFonte(status: string) {
  if (status === "ativo") return "sucesso" as const;
  if (status === "desativado") return "erro" as const;
  return "aviso" as const;
}

function StatusFonte({ fonte }: { fonte: Integracao | undefined }) {
  if (!fonte) return null;
  return (
    <Badge variant={varianteStatusFonte(fonte.status)}>
      Integração: {rotuloStatusFonte(fonte.status)}
    </Badge>
  );
}

/**
 * Painel executivo de inteligência governamental (3 níveis hierárquicos):
 * 1. Recursos e emendas favorecidas à organização (prioridade do gestor);
 * 2. Leitura visual comparativa das fases + central operacional de fluxos;
 * 3. Saúde das fontes oficiais e base pública consolidada.
 * Exibe exclusivamente dados reais de GET /api/v1/visao-geral e GET /api/v1/integracoes.
 */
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

  const hrefEmendasOrg = org?.cnpj
    ? comAno(`/emendas?cnpj=${encodeURIComponent(org.cnpj)}`, ano)
    : comAno("/emendas", ano);

  return (
    <div className="space-y-9">
      <CabecalhoPagina
        secao="Centro de comando · Visão geral"
        titulo={organizacaoSessao?.nome ?? "Nenhuma organização ativa"}
        descricao={
          organizacaoSessao ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm">
              <Badge variant="neutro">{rotuloTipoOrganizacao(organizacaoSessao.tipo)}</Badge>
              {org?.cnpj ? (
                <span className="font-mono text-xs text-muted-foreground">
                  CNPJ {formatarCnpj(org.cnpj)}
                </span>
              ) : null}
              {org?.municipio ? (
                <span className="text-muted-foreground">
                  ·{" "}
                  <Link href={`/municipios/${org.municipio.codigo_ibge}`} className={linkClasse}>
                    {org.municipio.nome} — {org.municipio.uf}
                  </Link>
                </span>
              ) : null}
              <span className="text-muted-foreground">
                · Você atua como <strong className="font-medium text-foreground">{rotuloPapel(sessao.papel)}</strong>
              </span>
            </div>
          ) : (
            "Selecione uma organização para ver os dados vinculados a ela."
          )
        }
        acoes={
          organizacaoSessao ? (
            <>
              <Link
                href={hrefEmendasOrg}
                className={buttonVariants({ variant: "primary", size: "sm" })}
              >
                <Radar aria-hidden="true" />
                Radar de emendas
              </Link>
              <Link
                href={comAno("/dossies", ano)}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                <FolderKanban aria-hidden="true" />
                Dossiês
              </Link>
            </>
          ) : undefined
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
  const {
    dados_publicos: publicos,
    fontes,
    emendas_da_organizacao: emendasOrg,
    organizacao,
  } = dados;
  const cguInativa = cgu ? cgu.status !== "ativo" : false;

  const fasesOrganizacao = [
    { rotulo: "Empenhado", valor: emendasOrg.empenhado },
    { rotulo: "Liquidado", valor: emendasOrg.liquidado },
    { rotulo: "Pago", valor: emendasOrg.pago },
  ];
  const temAlgumValorFase = fasesOrganizacao.some((f) => temValor(f.valor));

  return (
    <>
      {/* NÍVEL 1 — VISÃO ESTRATÉGICA DA ORGANIZAÇÃO */}
      <Secao
        id="emendas-org-titulo"
        titulo="Emendas favorecidas à organização"
        descricao="Valores por fase sobre documentos distintos favorecidos ao CNPJ da organização. Fases não se somam entre si e pagamento federal não equivale a saldo municipal."
      >
        {!emendasOrg.disponivel ? (
          <Alert variant="info" titulo="Valores indisponíveis para esta organização">
            {emendasOrg.motivo ?? "Os valores não estão disponíveis."}
          </Alert>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
              <IndicadorFinanceiro
                rotulo="Emendas vinculadas"
                valor={formatarInteiro(emendasOrg.emendas)}
                detalhe="Emendas federais distintas"
                icone={Radar}
                tom="neutro"
              />
              <IndicadorFinanceiro
                rotulo="Documentos"
                valor={formatarInteiro(emendasOrg.documentos)}
                detalhe="Empenhos, liquidações e pagamentos"
                icone={FileText}
                tom="neutro"
              />
              <IndicadorFinanceiro
                rotulo="Empenhado"
                valor={<ValorMonetario valor={emendasOrg.empenhado} />}
                ausente={!temValor(emendasOrg.empenhado)}
                detalhe="Fase de reserva orçamentária"
                icone={Landmark}
                tom="primario"
              />
              <IndicadorFinanceiro
                rotulo="Liquidado"
                valor={<ValorMonetario valor={emendasOrg.liquidado} />}
                ausente={!temValor(emendasOrg.liquidado)}
                detalhe="Despesa verificada na origem"
                icone={TrendingUp}
                tom="aviso"
              />
              <IndicadorFinanceiro
                rotulo="Pago"
                valor={<ValorMonetario valor={emendasOrg.pago} />}
                ausente={!temValor(emendasOrg.pago)}
                detalhe="Não equivale a saldo bancário"
                icone={CheckCircle2}
                tom="sucesso"
                className="sm:col-span-2 lg:col-span-1"
              />
            </div>

            {emendasOrg.documentos === 0 ? (
              <Alert
                variant="info"
                titulo="Nenhum documento financeiro favorecido a este CNPJ na base"
              >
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
              cobertura={
                organizacao?.cnpj
                  ? `favorecido CNPJ ${formatarCnpj(organizacao.cnpj)}`
                  : undefined
              }
            />
          </div>
        )}
      </Secao>

      {/* NÍVEL 2 — VISUALIZAÇÃO ANALÍTICA + CENTRAL OPERACIONAL */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <CartaoAnalitico
          titulo="Execução por fase financeira da organização"
          descricao="Comparativo visual entre as três fases oficiais (nunca somadas entre si)."
          acoes={
            organizacao?.cnpj ? (
              <Link
                href={comAno(`/emendas?cnpj=${encodeURIComponent(organizacao.cnpj)}`, ano)}
                className={cn(linkClasse, "inline-flex items-center gap-1 text-xs")}
              >
                Detalhar emendas <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            ) : null
          }
          rodape="Nota de governança: empenho, liquidação e pagamento são estágios sucessivos da mesma despesa; saldo municipal depende de extrato bancário conciliado no dossiê."
        >
          {emendasOrg.disponivel && temAlgumValorFase ? (
            <div className="space-y-4">
              <figure>
                <GraficoFases fases={fasesOrganizacao} />
                <figcaption className="sr-only">
                  Comparativo por fase das emendas favorecidas à organização: Empenhado, Liquidado e
                  Pago, conforme tabela abaixo.
                </figcaption>
              </figure>
              <div className="overflow-hidden rounded-lg border">
                <table className="w-full border-collapse text-xs">
                  <caption className="sr-only">
                    Valores por fase das emendas favorecidas à organização (alternativa em tabela ao
                    gráfico).
                  </caption>
                  <thead className="bg-surface-subtle">
                    <tr>
                      <th scope="col" className="border-b px-3 py-2 text-left font-semibold text-muted-foreground">
                        Fase financeira
                      </th>
                      <th scope="col" className="border-b px-3 py-2 text-right font-semibold text-muted-foreground">
                        Valor consolidado (BRL)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {fasesOrganizacao.map((fase) => (
                      <tr key={fase.rotulo}>
                        <th scope="row" className="px-3 py-2 text-left font-medium text-foreground">
                          {fase.rotulo}
                        </th>
                        <td className="px-3 py-2 text-right font-medium tabular-nums">
                          <ValorMonetario valor={fase.valor} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed bg-surface-subtle/60 px-5 py-8 text-center">
              <p className="font-display text-sm font-semibold text-foreground">
                Sem valores por fase para exibir graficamente
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted-foreground">
                Os gráficos aparecem automaticamente assim que houver documentos financeiros
                sincronizados e favorecidos ao CNPJ da organização.
              </p>
            </div>
          )}
        </CartaoAnalitico>

        <CartaoAnalitico
          titulo="Fluxos estratégicos"
          descricao="Acesso direto aos módulos de análise, compras, fiscalização e governança."
          classeCorpo="p-3"
        >
          <ul className="divide-y divide-border/70" aria-label="Atalhos estratégicos">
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
            <Atalho
              href={comAno("/dossies", ano)}
              icone={<FolderKanban aria-hidden="true" />}
              titulo="Dossiês de recursos"
              descricao="Documentos, elegibilidade, execução e relatórios"
            />
            <Atalho
              href="/compras"
              icone={<ShoppingCart aria-hidden="true" />}
              titulo="Pesquisa de preços (PNCP)"
              descricao="Referenciais estatísticos com detecção de outliers"
            />
            <Atalho
              href={comAno("/fiscal", ano)}
              icone={<Landmark aria-hidden="true" />}
              titulo="Inteligência fiscal (RREO)"
              descricao="Série histórica bimestral SICONFI / Tesouro Nacional"
            />
            <Atalho
              href="/assistente"
              icone={<Sparkles aria-hidden="true" />}
              titulo="Assistente IA documental"
              descricao="Síntese com citações verificáveis e revisão humana"
            />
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
          </ul>
        </CartaoAnalitico>
      </div>

      {/* NÍVEL 3 — BASE PÚBLICA CONSOLIDADA E SAÚDE DAS FONTES OFICIAIS */}
      <Secao
        id="base-titulo"
        titulo="Base de dados públicos"
        descricao="Contagens reais da base consolidada nacional da plataforma (não são estimativas)."
      >
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <IndicadorFinanceiro
            rotulo="Municípios"
            valor={formatarInteiro(publicos.municipios)}
            detalhe={ibge?.nome ?? "IBGE"}
            selo={<StatusFonte fonte={ibge} />}
            icone={MapPin}
            tom="neutro"
          />
          <IndicadorFinanceiro
            rotulo="Unidades da Federação"
            valor={formatarInteiro(publicos.ufs)}
            detalhe={ibge?.nome ?? "IBGE"}
            icone={Database}
            tom="neutro"
          />
          <IndicadorFinanceiro
            rotulo="Emendas na base"
            valor={formatarInteiro(publicos.emendas)}
            detalhe={cgu?.nome ?? "CGU"}
            selo={<StatusFonte fonte={cgu} />}
            icone={Radar}
            tom="neutro"
          />
          <IndicadorFinanceiro
            rotulo="Documentos financeiros"
            valor={formatarInteiro(publicos.documentos_financeiros)}
            detalhe={`Empenhos, liquidações e pagamentos · ${cgu?.nome ?? "CGU"}`}
            icone={FileText}
            tom="neutro"
          />
        </div>
        <div className="space-y-1 pt-1">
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
        descricao="Situação operacional do catálogo de fontes oficiais."
        acoes={
          <Link
            href="/integracoes"
            className={cn(linkClasse, "inline-flex items-center gap-1 text-sm")}
          >
            Abrir central de integrações <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        }
      >
        <div className="grid gap-3.5 sm:grid-cols-3">
          <IndicadorFinanceiro
            rotulo="Fontes ativas"
            valor={`${formatarInteiro(fontes.ativas)} de ${formatarInteiro(fontes.total)}`}
            detalhe="Contrato verificado e sincronização habilitada"
            icone={Cable}
            tom="sucesso"
          />
          <IndicadorFinanceiro
            rotulo="Não verificadas"
            valor={formatarInteiro(fontes.nao_verificadas)}
            detalhe="Aguardando validação do contrato oficial ou credencial"
            icone={ShieldAlert}
            tom={fontes.nao_verificadas > 0 ? "aviso" : "neutro"}
          />
          <IndicadorFinanceiro
            rotulo="Última sincronização"
            valor={
              fontes.ultima_sincronizacao ? (
                <time dateTime={fontes.ultima_sincronizacao} className="text-xl">
                  {formatarInstante(fontes.ultima_sincronizacao)}
                </time>
              ) : (
                "Nenhuma"
              )
            }
            ausente={!fontes.ultima_sincronizacao}
            detalhe="Execução concluída com sucesso mais recente (horário de Brasília)"
            icone={Clock}
            tom="primario"
          />
        </div>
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
    <li>
      <Link
        href={href}
        className="group flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-surface-muted/75 focus-visible:-outline-offset-2"
      >
        <span
          aria-hidden="true"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border bg-surface-subtle text-primary transition-colors group-hover:border-primary/40 group-hover:bg-primary/10 [&>svg]:size-4"
        >
          {icone}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-foreground group-hover:text-primary">
            {titulo}
          </span>
          <span className="block truncate text-xs text-muted-foreground">{descricao}</span>
        </span>
        <ArrowRight
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}
