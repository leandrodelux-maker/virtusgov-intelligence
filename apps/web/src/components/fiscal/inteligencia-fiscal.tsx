"use client";

import { ChartColumnBig, Funnel, Landmark, MapPin, SearchX } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";

import { CarregandoBloco, CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { useAnoSelecionado } from "@/components/shell/seletor-exercicio";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { Campo } from "@/components/ui/text-field";
import { rotuloStatusFonte, useIntegracoes, useVisaoGeral, type Integracao } from "@/lib/consultas";
import { anoAtual, PARAMETRO_ANO } from "@/lib/exercicio";
import {
  CAMPOS_FISCAL,
  descreverMotivoSemPerCapita,
  distintos,
  EXERCICIO_MINIMO_FISCAL,
  filtrosFiscaisCompletos,
  filtrosFiscalParaParams,
  formatarValorFiscal,
  lerFiltrosFiscalDaUrl,
  populacoesPorExercicio,
  ROTULOS_FISCAL,
  rotuloPeriodo,
  rotuloUnidade,
  UNIDADE_BRL,
  validarFiltrosFiscal,
  type BrutosFiscal,
  type CampoFiscal,
  type ErrosFiscal,
  type FiltrosFiscal,
} from "@/lib/filtros-fiscal";
import {
  FONTE_SICONFI,
  useRreo,
  useSerieFiscal,
  type EntregaFiscal,
  type ObservacaoFiscal,
  type RespostaRreo,
} from "@/lib/fiscal";
import {
  formatarInstante,
  formatarInteiro,
  formatarMoeda,
  NAO_INFORMADO,
  normalizarTexto,
} from "@/lib/formatacao";

import type { PontoSerie } from "./grafico-serie";

const GraficoSerie = dynamic(() => import("./grafico-serie"), {
  ssr: false,
  loading: () => <Skeleton className="h-56 w-full" />,
});

const TODAS = "";

function SeloUnidade({ unidade }: { unidade: string }) {
  return <Badge variant={unidade === UNIDADE_BRL ? "info" : "neutro"}>{rotuloUnidade(unidade)}</Badge>;
}

function PerCapita({ obs }: { obs: ObservacaoFiscal }) {
  if (obs.per_capita !== null) {
    return (
      <span className="block">
        {formatarMoeda(obs.per_capita)}
        <span className="block text-xs text-muted-foreground">por habitante</span>
      </span>
    );
  }
  return (
    <span className="block whitespace-normal text-xs text-muted-foreground">
      {descreverMotivoSemPerCapita(obs.motivo_sem_per_capita)}
    </span>
  );
}

/**
 * Inteligência fiscal (GET /api/v1/fiscal/rreo e /fiscal/serie): RREO do SICONFI por município,
 * exercício e bimestre, com a unidade de cada observação, per capita só para valores em R$ (com
 * o motivo quando não houver), o denominador (população do MESMO exercício) explícito, a série
 * de uma conta em gráfico com tabela equivalente e o extrato de entregas do ente.
 */
export function InteligenciaFiscal() {
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const chaveUrl = params.toString();
  const anoCabecalho = useAnoSelecionado();
  const visao = useVisaoGeral();
  const integracoes = useIntegracoes();
  const siconfi = integracoes.data?.find((f) => f.codigo === FONTE_SICONFI);

  const { filtros: daUrl, invalidos } = useMemo(
    () => lerFiltrosFiscalDaUrl(new URLSearchParams(chaveUrl)),
    [chaveUrl],
  );
  const municipioOrganizacao = visao.data?.organizacao?.municipio ?? null;
  const exercicioPadrao =
    anoCabecalho !== null && anoCabecalho >= EXERCICIO_MINIMO_FISCAL ? anoCabecalho : anoAtual() - 1;
  const filtros: FiltrosFiscal = {
    ...daUrl,
    municipio_ibge: daUrl.municipio_ibge ?? municipioOrganizacao?.codigo_ibge,
    exercicio: daUrl.exercicio ?? exercicioPadrao,
  };
  const chaveFiltros = filtrosFiscalParaParams(filtros).toString();
  const consulta = useRreo(filtros);
  const completo = filtrosFiscaisCompletos(filtros);
  const resposta = completo ? consulta.data : undefined;

  function aplicar(novos: FiltrosFiscal) {
    const consultaUrl = filtrosFiscalParaParams(novos);
    const ano = new URLSearchParams(chaveUrl).get(PARAMETRO_ANO);
    if (ano) consultaUrl.set(PARAMETRO_ANO, ano);
    router.replace(`${caminho}?${consultaUrl.toString()}`, { scroll: false });
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Inteligência fiscal"
        titulo="Execução orçamentária (RREO)"
        descricao={
          <>
            Relatório Resumido de Execução Orçamentária publicado pelo ente no SICONFI (Tesouro
            Nacional), por exercício e bimestre. Cada observação traz a unidade (R$ ou percentual);
            o per capita só existe para valores em R$, com a população informada pelo SICONFI para
            o mesmo exercício.
          </>
        }
      />

      {invalidos.length > 0 ? (
        <Alert variant="aviso" titulo="Alguns parâmetros da URL foram ignorados">
          Valores inválidos para: {invalidos.map((campo) => ROTULOS_FISCAL[campo]).join(", ")}.
        </Alert>
      ) : null}

      <FormularioFiscal
        key={chaveFiltros}
        filtros={filtros}
        municipioOrganizacao={municipioOrganizacao}
        usaPadroes={{
          municipio: !daUrl.municipio_ibge && Boolean(municipioOrganizacao),
          exercicio: !daUrl.exercicio,
        }}
        aoAplicar={aplicar}
      />

      {!filtros.municipio_ibge ? (
        <EstadoVazio icone={MapPin} titulo="Informe o município">
          <p>
            A organização ativa não tem município de referência cadastrado. Informe o código IBGE
            do município (7 dígitos) para consultar o RREO.
          </p>
        </EstadoVazio>
      ) : consulta.isPending ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">Carregando o RREO…</span>
          <CarregandoBloco />
          <CarregandoTabela rotulo="Carregando observações…" colunas={5} />
        </div>
      ) : consulta.isError && !resposta ? (
        <EstadoErro
          erro={consulta.error}
          aoTentarNovamente={() => consulta.refetch()}
          tentando={consulta.isFetching}
        />
      ) : resposta ? (
        <ResultadoRreo
          key={chaveFiltros}
          resposta={resposta}
          filtros={filtros}
          siconfi={siconfi}
          statusFonteIndisponivel={integracoes.isError}
          atualizando={consulta.isFetching}
        />
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ formulário

function brutosDe(filtros: FiltrosFiscal): BrutosFiscal {
  return {
    municipio_ibge: filtros.municipio_ibge ?? "",
    exercicio: filtros.exercicio ? String(filtros.exercicio) : "",
    periodo: filtros.periodo ? String(filtros.periodo) : "",
    anexo: filtros.anexo ?? "",
    conta: filtros.conta ?? "",
  };
}

function FormularioFiscal({
  filtros,
  municipioOrganizacao,
  usaPadroes,
  aoAplicar,
}: {
  filtros: FiltrosFiscal;
  municipioOrganizacao: { codigo_ibge: string; nome: string; uf: string } | null;
  usaPadroes: { municipio: boolean; exercicio: boolean };
  aoAplicar: (filtros: FiltrosFiscal) => void;
}) {
  const [valores, setValores] = useState<BrutosFiscal>(() => brutosDe(filtros));
  const [erros, setErros] = useState<ErrosFiscal>({});
  const formulario = useRef<HTMLFormElement>(null);

  function alterar(campo: CampoFiscal, valor: string) {
    setValores((atuais) => ({ ...atuais, [campo]: valor }));
    if (erros[campo]) setErros((atuais) => ({ ...atuais, [campo]: undefined }));
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarFiltrosFiscal(valores);
    setErros(resultado.erros);
    const primeiro = CAMPOS_FISCAL.find((campo) => resultado.erros[campo]);
    if (primeiro) {
      formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus();
      return;
    }
    aoAplicar(resultado.filtros);
  }

  return (
    <form
      ref={formulario}
      role="search"
      aria-label="Consulta do RREO"
      noValidate
      onSubmit={enviar}
      className="space-y-4 rounded-md border bg-surface p-4 sm:p-5"
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Campo
          id="fiscal-municipio"
          rotulo={ROTULOS_FISCAL.municipio_ibge}
          erro={erros.municipio_ibge}
          descricao={
            usaPadroes.municipio && municipioOrganizacao
              ? `Padrão: município da organização (${municipioOrganizacao.nome} — ${municipioOrganizacao.uf}).`
              : undefined
          }
        >
          {(controle) => (
            <Input
              {...controle}
              name="municipio_ibge"
              value={valores.municipio_ibge ?? ""}
              inputMode="numeric"
              autoComplete="off"
              maxLength={7}
              placeholder="7 dígitos"
              onChange={(e) => alterar("municipio_ibge", e.target.value)}
            />
          )}
        </Campo>
        <Campo
          id="fiscal-exercicio"
          rotulo={ROTULOS_FISCAL.exercicio}
          erro={erros.exercicio}
          descricao={usaPadroes.exercicio ? "Padrão: exercício do cabeçalho ou o ano anterior." : undefined}
        >
          {(controle) => (
            <Input
              {...controle}
              name="exercicio"
              value={valores.exercicio ?? ""}
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              onChange={(e) => alterar("exercicio", e.target.value)}
            />
          )}
        </Campo>
        <Campo id="fiscal-periodo" rotulo={ROTULOS_FISCAL.periodo} erro={erros.periodo}>
          {(controle) => (
            <Select
              {...controle}
              name="periodo"
              value={valores.periodo ?? ""}
              onChange={(e) => alterar("periodo", e.target.value)}
            >
              <option value="">Todos os bimestres</option>
              {[1, 2, 3, 4, 5, 6].map((p) => (
                <option key={p} value={p}>
                  {rotuloPeriodo(p)}
                </option>
              ))}
            </Select>
          )}
        </Campo>
        <Campo
          id="fiscal-anexo"
          rotulo={ROTULOS_FISCAL.anexo}
          erro={erros.anexo}
          descricao="Opcional; nome exato do SICONFI (ex.: RREO-Anexo 01)."
        >
          {(controle) => (
            <Input
              {...controle}
              name="anexo"
              value={valores.anexo ?? ""}
              autoComplete="off"
              maxLength={60}
              onChange={(e) => alterar("anexo", e.target.value)}
            />
          )}
        </Campo>
        <Campo
          id="fiscal-conta"
          rotulo={ROTULOS_FISCAL.conta}
          erro={erros.conta}
          descricao="Opcional; código da conta no SICONFI."
        >
          {(controle) => (
            <Input
              {...controle}
              name="conta"
              value={valores.conta ?? ""}
              autoComplete="off"
              maxLength={120}
              onChange={(e) => alterar("conta", e.target.value)}
            />
          )}
        </Campo>
      </div>
      <Button type="submit">
        <Funnel aria-hidden="true" />
        Consultar RREO
      </Button>
    </form>
  );
}

// ------------------------------------------------------------------ resultado

interface Linha {
  id: string;
  obs: ObservacaoFiscal;
}

const coluna = criarColunas<Linha>();

function Item({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{termo}</dt>
      <dd className="mt-1.5 break-words text-sm">{children}</dd>
    </div>
  );
}

function chaveSerie(obs: ObservacaoFiscal): string {
  return `${obs.anexo}|${obs.conta_codigo}|${obs.conta ?? ""}|${obs.coluna}`;
}

function ResultadoRreo({
  resposta,
  filtros,
  siconfi,
  statusFonteIndisponivel,
  atualizando,
}: {
  resposta: RespostaRreo;
  filtros: FiltrosFiscal;
  siconfi: Integracao | undefined;
  statusFonteIndisponivel: boolean;
  atualizando: boolean;
}) {
  const observacoes = resposta.observacoes;
  const anexos = useMemo(() => distintos(observacoes, (o) => o.anexo), [observacoes]);
  const [anexoEscolhido, setAnexo] = useState<string | null>(null);
  const anexo = anexoEscolhido && anexos.includes(anexoEscolhido) ? anexoEscolhido : (anexos[0] ?? "");
  const doAnexo = useMemo(() => observacoes.filter((o) => o.anexo === anexo), [observacoes, anexo]);
  const colunas = useMemo(() => distintos(doAnexo, (o) => o.coluna), [doAnexo]);
  const [colunaEscolhida, setColuna] = useState<string | null>(null);
  const colunaAtiva =
    colunaEscolhida === TODAS || (colunaEscolhida && colunas.includes(colunaEscolhida))
      ? colunaEscolhida
      : (colunas[0] ?? TODAS);
  const [busca, setBusca] = useState("");
  const termo = normalizarTexto(busca);

  const linhas: Linha[] = useMemo(
    () =>
      doAnexo
        .map((obs, indice) => ({ obs, id: `${chaveSerie(obs)}|${obs.exercicio}|${obs.periodo}|${indice}` }))
        .filter(
          ({ obs }) =>
            (colunaAtiva === TODAS || obs.coluna === colunaAtiva) &&
            (!termo || normalizarTexto(`${obs.conta ?? ""} ${obs.conta_codigo}`).includes(termo)),
        ),
    [doAnexo, colunaAtiva, termo],
  );

  const [serieEscolhida, setSerie] = useState<string | null>(null);
  const padraoSerie = linhas.find((l) => l.obs.unidade === UNIDADE_BRL) ?? linhas[0];
  const serie =
    (serieEscolhida && doAnexo.find((o) => chaveSerie(o) === serieEscolhida)) || padraoSerie?.obs || null;
  const chaveAtiva = serie ? chaveSerie(serie) : null;

  const colunasTabela = useMemo<ColunasTabela<Linha>>(
    () => [
      coluna.accessor((l) => l.obs.conta ?? l.obs.conta_codigo, {
        id: "conta",
        header: "Conta",
        meta: { cabecalhoDaLinha: true, classe: "min-w-64 max-w-md" },
        cell: (info) => {
          const { obs } = info.row.original;
          return (
            <span className="block">
              <span className="font-medium">{obs.conta ?? "Descrição não informada"}</span>
              <span className="block break-all text-xs text-muted-foreground">{obs.conta_codigo}</span>
            </span>
          );
        },
      }),
      ...(colunaAtiva === TODAS
        ? [
            coluna.accessor((l) => l.obs.coluna, {
              id: "coluna",
              header: "Coluna do demonstrativo",
              meta: { classe: "min-w-40" },
              cell: (info) => info.getValue(),
            }),
          ]
        : []),
      coluna.accessor((l) => l.obs.periodo, {
        id: "periodo",
        header: "Período",
        meta: { classe: "whitespace-nowrap" },
        cell: (info) => `${info.row.original.obs.exercicio} · ${rotuloPeriodo(info.getValue())}`,
      }),
      coluna.accessor((l) => l.obs.unidade, {
        id: "unidade",
        header: "Unidade",
        cell: (info) => <SeloUnidade unidade={info.getValue()} />,
      }),
      coluna.accessor((l) => l.obs.valor, {
        id: "valor",
        header: "Valor",
        meta: { numerico: true },
        cell: (info) => {
          const { obs } = info.row.original;
          return obs.valor === null ? (
            <span className="text-muted-foreground">{NAO_INFORMADO}</span>
          ) : (
            formatarValorFiscal(obs.valor, obs.unidade)
          );
        },
      }),
      coluna.accessor((l) => l.obs.per_capita, {
        id: "per_capita",
        header: "Per capita",
        meta: { numerico: true, classe: "min-w-36" },
        cell: (info) => <PerCapita obs={info.row.original.obs} />,
      }),
      coluna.display({
        id: "serie",
        header: "Série",
        cell: (info) => {
          const { obs } = info.row.original;
          const ativa = chaveSerie(obs) === chaveAtiva;
          return (
            <Button
              variant={ativa ? "secondary" : "ghost"}
              size="sm"
              aria-pressed={ativa}
              aria-label={`Ver série: ${obs.conta ?? obs.conta_codigo} — ${obs.coluna}`}
              onClick={() => {
                setSerie(chaveSerie(obs));
                document.getElementById("fiscal-serie")?.scrollIntoView({ block: "start" });
              }}
            >
              <ChartColumnBig aria-hidden="true" />
              Série
            </Button>
          );
        },
      }),
    ],
    [colunaAtiva, chaveAtiva],
  );

  const populacoes = populacoesPorExercicio(observacoes);

  if (observacoes.length === 0) {
    return (
      <div className="space-y-6">
        <EstadoVazio icone={SearchX} titulo="Nenhuma observação do RREO para o recorte">
          <p>
            A base consolidada não tem observações do RREO de {filtros.exercicio} para o município{" "}
            {filtros.municipio_ibge}
            {filtros.periodo ? ` no ${rotuloPeriodo(filtros.periodo)}` : ""}
            {filtros.anexo ? `, anexo “${filtros.anexo}”` : ""}
            {filtros.conta ? `, conta “${filtros.conta}”` : ""}. Ausência na base não significa valor
            zero: só os recortes já sincronizados do SICONFI aparecem aqui.
          </p>
          <p>
            {statusFonteIndisponivel || !siconfi
              ? "Não foi possível consultar agora o status da integração com o SICONFI."
              : `Integração ${siconfi.nome}: “${rotuloStatusFonte(siconfi.status)}”${
                  siconfi.ultima_sincronizacao_sucesso
                    ? `, última sincronização em ${formatarInstante(siconfi.ultima_sincronizacao_sucesso)} (horário de Brasília).`
                    : ", sem sincronização concluída."
                }`}
          </p>
        </EstadoVazio>
        <Entregas entregas={resposta.entregas} exercicio={filtros.exercicio} />
        <NotaFiscal resposta={resposta} siconfi={siconfi} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="fiscal-resumo" className="space-y-3">
        <h2 id="fiscal-resumo" className="sr-only">
          Resumo da consulta
        </h2>
        <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-4">
          <Item termo="Município">
            <Link
              href={`/municipios/${resposta.municipio_ibge}`}
              className="tabular-nums text-primary underline-offset-4 hover:underline"
            >
              IBGE {resposta.municipio_ibge}
            </Link>
          </Item>
          <Item termo="Observações">
            {formatarInteiro(observacoes.length)} · {formatarInteiro(anexos.length)}{" "}
            {anexos.length === 1 ? "anexo" : "anexos"}
          </Item>
          <Item termo="Denominador do per capita">
            <ul className="space-y-0.5">
              {populacoes.map(({ exercicio, populacoes: valores }) => (
                <li key={exercicio}>
                  População informada pelo SICONFI para o exercício {exercicio}:{" "}
                  {valores
                    .map((p) => (p === null ? "não informada" : `${formatarInteiro(p)} habitantes`))
                    .join("; ")}
                </li>
              ))}
            </ul>
          </Item>
          <Item termo="Coletado em">
            {resposta.coletado_em ? (
              <>
                <time dateTime={resposta.coletado_em}>{formatarInstante(resposta.coletado_em)}</time> (horário de
                Brasília)
              </>
            ) : (
              NAO_INFORMADO
            )}
          </Item>
        </dl>
        <p className="text-xs leading-5 text-muted-foreground">
          Fórmula: {resposta.formula} Colunas de saldo, quando existem, são publicadas pelo ente no
          próprio RREO; o VirtusGov não calcula saldos.
        </p>
      </section>

      <section aria-labelledby="fiscal-observacoes" className="space-y-3">
        <h2 id="fiscal-observacoes" className="text-base font-semibold leading-6">
          Observações do demonstrativo
        </h2>
        <div className="grid gap-4 rounded-md border bg-surface p-4 sm:grid-cols-3 sm:p-5">
          <Campo id="fiscal-filtro-anexo" rotulo="Anexo">
            {(controle) => (
              <Select {...controle} value={anexo} onChange={(e) => setAnexo(e.target.value)}>
                {anexos.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
          <Campo id="fiscal-filtro-coluna" rotulo="Coluna do demonstrativo">
            {(controle) => (
              <Select {...controle} value={colunaAtiva} onChange={(e) => setColuna(e.target.value)}>
                <option value={TODAS}>Todas as colunas</option>
                {colunas.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
          <Campo id="fiscal-filtro-busca" rotulo="Buscar conta">
            {(controle) => (
              <Input
                {...controle}
                value={busca}
                autoComplete="off"
                placeholder="Descrição ou código"
                onChange={(e) => setBusca(e.target.value)}
              />
            )}
          </Campo>
        </div>
        {linhas.length === 0 ? (
          <EstadoVazio icone={SearchX} titulo="Nenhuma conta corresponde à busca">
            <p>Revise o texto buscado ou escolha outra coluna.</p>
          </EstadoVazio>
        ) : (
          <TabelaDados
            colunas={colunasTabela}
            dados={linhas}
            idDaLinha={(l) => l.id}
            legenda={
              <>
                {anexo}
                {colunaAtiva ? ` — coluna “${colunaAtiva}”` : " — todas as colunas"}. Valores como
                publicados no SICONFI, na unidade indicada; “Não informado” = ausente na fonte (nunca
                zero). {formatarInteiro(linhas.length)}{" "}
                {linhas.length === 1 ? "observação exibida" : "observações exibidas"}.
                {atualizando ? " Atualizando…" : ""}
              </>
            }
            rotuloRegiao="Tabela de observações do RREO (role horizontalmente para ver todas as colunas)"
          />
        )}
      </section>

      {serie && filtros.municipio_ibge ? (
        <SerieConta municipio={filtros.municipio_ibge} selecionada={serie} />
      ) : null}

      <Entregas entregas={resposta.entregas} exercicio={filtros.exercicio} />
      <NotaFiscal resposta={resposta} siconfi={siconfi} />
    </div>
  );
}

function NotaFiscal({ resposta, siconfi }: { resposta: RespostaRreo; siconfi: Integracao | undefined }) {
  return (
    <NotaFonte
      fonte={resposta.fonte}
      atualizadoEm={resposta.coletado_em}
      rotuloAtualizacao="Coletado em"
      cobertura="recortes sincronizados (município, exercício, bimestre e anexo)"
      documentacao={siconfi?.documentacao}
    />
  );
}

// ------------------------------------------------------------------ série

interface PontoTabela {
  id: string;
  obs: ObservacaoFiscal;
}

const colunaSerie = criarColunas<PontoTabela>();

const COLUNAS_SERIE: ColunasTabela<PontoTabela> = [
  colunaSerie.accessor((p) => `${p.obs.exercicio}-${p.obs.periodo}`, {
    id: "periodo",
    header: "Exercício e período",
    meta: { cabecalhoDaLinha: true, classe: "whitespace-nowrap" },
    cell: (info) => `${info.row.original.obs.exercicio} · ${rotuloPeriodo(info.row.original.obs.periodo)}`,
  }),
  colunaSerie.accessor((p) => p.obs.valor, {
    id: "valor",
    header: "Valor",
    meta: { numerico: true },
    cell: (info) => formatarValorFiscal(info.row.original.obs.valor, info.row.original.obs.unidade),
  }),
  colunaSerie.accessor((p) => p.obs.unidade, {
    id: "unidade",
    header: "Unidade",
    cell: (info) => <SeloUnidade unidade={info.getValue()} />,
  }),
  colunaSerie.accessor((p) => p.obs.populacao, {
    id: "populacao",
    header: "População do exercício (SICONFI)",
    meta: { numerico: true },
    cell: (info) => {
      const valor = info.getValue();
      return valor === null ? <span className="text-muted-foreground">Não informada</span> : formatarInteiro(valor);
    },
  }),
  colunaSerie.accessor((p) => p.obs.per_capita, {
    id: "per_capita",
    header: "Per capita",
    meta: { numerico: true, classe: "min-w-36" },
    cell: (info) => <PerCapita obs={info.row.original.obs} />,
  }),
];

function SerieConta({ municipio, selecionada }: { municipio: string; selecionada: ObservacaoFiscal }) {
  const consulta = useSerieFiscal({
    municipio_ibge: municipio,
    anexo: selecionada.anexo,
    conta: selecionada.conta_codigo,
    coluna: selecionada.coluna,
  });
  const todos = consulta.data ?? [];
  // o mesmo código de conta pode repetir no RREO com descrições diferentes (linhas distintas):
  // a série usa só a linha com a mesma descrição, sem misturar valores
  const pontos = todos.filter((o) => (o.conta ?? "") === (selecionada.conta ?? ""));
  const omitidos = todos.length - pontos.length;
  const nome = `${selecionada.conta ?? selecionada.conta_codigo} — ${selecionada.coluna}`;
  const grafico: PontoSerie[] = pontos.map((o) => ({
    rotulo: `${o.exercicio} · ${o.periodo}º bim.`,
    valor: o.valor,
    unidade: o.unidade,
  }));

  return (
    <section id="fiscal-serie" aria-labelledby="fiscal-serie-titulo" className="scroll-mt-20 space-y-3">
      <div className="space-y-1">
        <h2 id="fiscal-serie-titulo" className="text-base font-semibold leading-6">
          Série comparável: <span className="break-words">{nome}</span>
        </h2>
        <p className="text-sm text-muted-foreground">
          {selecionada.anexo} · código {selecionada.conta_codigo}. Todos os exercícios e bimestres
          sincronizados para esta conta e coluna.
        </p>
      </div>
      {consulta.isPending ? (
        <CarregandoBloco rotulo="Carregando a série…" />
      ) : consulta.isError && !consulta.data ? (
        <EstadoErro erro={consulta.error} aoTentarNovamente={() => consulta.refetch()} tentando={consulta.isFetching} />
      ) : pontos.length === 0 ? (
        <EstadoVazio icone={Landmark} titulo="Sem observações para a série">
          <p>Nenhum exercício sincronizado para esta conta e coluna.</p>
        </EstadoVazio>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <figure className="rounded-md border bg-surface p-4">
            <GraficoSerie pontos={grafico} />
            <figcaption className="mt-2 text-xs leading-5 text-muted-foreground">
              Gráfico de barras da série (mesmos valores da tabela ao lado).
              {pontos.length === 1 ? " Só um período sincronizado até agora." : ""}
            </figcaption>
          </figure>
          <TabelaDados
            colunas={COLUNAS_SERIE}
            dados={pontos.map((obs, indice) => ({ obs, id: `${obs.exercicio}-${obs.periodo}-${indice}` }))}
            idDaLinha={(p) => p.id}
            legenda={`Série de “${nome}” por exercício e bimestre (alternativa em tabela ao gráfico). Per capita com a população do mesmo exercício.`}
            rotuloRegiao="Tabela da série (role horizontalmente para ver todas as colunas)"
          />
        </div>
      )}
      {omitidos > 0 ? (
        <p className="text-xs text-muted-foreground">
          {omitidos} {omitidos === 1 ? "observação" : "observações"} com o mesmo código de conta e outra
          descrição (linha distinta do demonstrativo) {omitidos === 1 ? "foi omitida" : "foram omitidas"} da
          série.
        </p>
      ) : null}
    </section>
  );
}

// ------------------------------------------------------------------ entregas

const colunaEntrega = criarColunas<EntregaFiscal & { id: string }>();

const COLUNAS_ENTREGAS: ColunasTabela<EntregaFiscal & { id: string }> = [
  colunaEntrega.accessor("entregavel", {
    header: "Entregável",
    meta: { cabecalhoDaLinha: true, classe: "min-w-48" },
    cell: (info) => info.getValue(),
  }),
  colunaEntrega.accessor("instituicao", {
    header: "Instituição",
    meta: { classe: "min-w-48" },
    cell: (info) => info.getValue(),
  }),
  colunaEntrega.accessor("periodo", {
    header: "Período",
    meta: { numerico: true },
    cell: (info) => info.getValue(),
  }),
  colunaEntrega.accessor("status", {
    header: "Status",
    cell: (info) => info.getValue() ?? <span className="text-muted-foreground">{NAO_INFORMADO}</span>,
  }),
  colunaEntrega.accessor("data_status", {
    header: "Data do status",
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
];

function Entregas({ entregas, exercicio }: { entregas: EntregaFiscal[]; exercicio: number | undefined }) {
  const linhas = useMemo(
    () => entregas.map((e, indice) => ({ ...e, id: `${e.entregavel}|${e.instituicao}|${e.periodo}|${indice}` })),
    [entregas],
  );
  return (
    <section aria-labelledby="fiscal-entregas" className="space-y-3">
      <div className="space-y-1">
        <h2 id="fiscal-entregas" className="text-base font-semibold leading-6">
          Entregas do ente ao SICONFI{exercicio ? ` — exercício ${exercicio}` : ""}
        </h2>
        <p className="text-sm text-muted-foreground">
          Extrato de entregas (RREO, RGF, DCA, MSC) informado pelo SICONFI. O contrato não informa a
          periodicidade de cada entrega (o período é exibido como número) e o status aparece com o
          código da fonte, sem tradução.
        </p>
      </div>
      {linhas.length === 0 ? (
        <EstadoVazio titulo="Nenhuma entrega registrada na base para o exercício">
          <p>O extrato de entregas não foi sincronizado para este município e exercício.</p>
        </EstadoVazio>
      ) : (
        <TabelaDados
          colunas={COLUNAS_ENTREGAS}
          dados={linhas}
          idDaLinha={(e) => e.id}
          legenda={`Extrato de entregas do SICONFI: ${formatarInteiro(linhas.length)} ${linhas.length === 1 ? "entrega" : "entregas"}; horários de Brasília.`}
          rotuloRegiao="Tabela de entregas ao SICONFI (role horizontalmente para ver todas as colunas)"
        />
      )}
    </section>
  );
}
