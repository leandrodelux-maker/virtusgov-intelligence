"use client";

import { CalendarRange, FileChartColumn, FileText } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";

import { BaixarArquivo } from "@/components/dados/baixar-arquivo";
import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { HashVerificavel } from "@/components/dados/hash";
import { StatusFonte } from "@/components/integracoes/rotulos";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LinkExterno } from "@/components/ui/link-externo";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { Campo } from "@/components/ui/text-field";
import {
  nomeRelatorioAlertasCsv,
  urlRelatorioAlertasCsv,
  useRelatorioAlertas,
  type EventoAlerta,
  type FonteRelatorio,
  type RelatorioAlertas,
} from "@/lib/alertas";
import { periodoPadrao, rotuloMudanca, validarPeriodo } from "@/lib/assinaturas-alertas";
import { PARAMETRO_ANO } from "@/lib/exercicio";
import { formatarData, formatarInstante, formatarInteiro, NAO_INFORMADO } from "@/lib/formatacao";

function Item({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{termo}</dt>
      <dd className="mt-1.5 break-words text-sm">{children}</dd>
    </div>
  );
}

const colunaFonte = criarColunas<FonteRelatorio>();
const COLUNAS_FONTES: ColunasTabela<FonteRelatorio> = [
  colunaFonte.accessor("nome", {
    header: "Fonte",
    meta: { cabecalhoDaLinha: true, classe: "min-w-48" },
    cell: (info) => (
      <span className="block">
        <span className="font-medium">{info.getValue()}</span>
        <span className="block text-xs text-muted-foreground">{info.row.original.publicador}</span>
      </span>
    ),
  }),
  colunaFonte.accessor("status", {
    header: "Status",
    cell: (info) => <StatusFonte status={info.getValue()} />,
  }),
  colunaFonte.accessor("contrato_verificado_em", {
    header: "Contrato verificado em",
    meta: { classe: "whitespace-nowrap" },
    cell: (info) => {
      const valor = info.getValue();
      return valor ? formatarInstante(valor) : <span className="text-muted-foreground">Não verificado</span>;
    },
  }),
  colunaFonte.accessor("ultima_sincronizacao_ok", {
    header: "Última sincronização com sucesso",
    meta: { classe: "whitespace-nowrap" },
    cell: (info) => {
      const valor = info.getValue();
      return valor ? formatarInstante(valor) : <span className="text-muted-foreground">Nenhuma</span>;
    },
  }),
  colunaFonte.accessor("tipos_de_evento", {
    header: "Tipos de evento",
    meta: { classe: "min-w-40" },
    cell: (info) => <span className="break-words text-xs">{info.getValue().join(", ")}</span>,
  }),
];

function colunasEventos(rotuloTipo: (codigo: string) => string): ColunasTabela<EventoAlerta> {
  const coluna = criarColunas<EventoAlerta>();
  return [
    coluna.accessor("titulo", {
      header: "Evento",
      meta: { cabecalhoDaLinha: true, classe: "min-w-64 max-w-md" },
      cell: (info) => {
        const e = info.row.original;
        return (
          <span className="block space-y-0.5">
            <span className="block font-medium">{e.titulo}</span>
            <span className="block text-xs text-muted-foreground">
              {rotuloTipo(e.tipo)} · {rotuloMudanca(e.mudanca)} · {e.fonte_nome}
            </span>
          </span>
        );
      },
    }),
    coluna.accessor("detectado_em", {
      header: "Detectado em",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => <time dateTime={info.getValue()}>{formatarInstante(info.getValue())}</time>,
    }),
    coluna.accessor("data_referencia", {
      header: "Data de referência",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => formatarData(info.getValue()),
    }),
    coluna.accessor("municipio_ibge", {
      header: "Município e sujeito",
      meta: { classe: "min-w-36" },
      cell: (info) => {
        const e = info.row.original;
        return (
          <span className="block text-xs">
            {e.municipio_ibge ? `IBGE ${e.municipio_ibge}` : "Município não informado"}
            <span className="block break-all text-muted-foreground">{e.sujeito ?? NAO_INFORMADO}</span>
          </span>
        );
      },
    }),
    coluna.accessor((e) => e.verificacao.sha256, {
      id: "verificacao",
      header: "Verificação",
      meta: { classe: "min-w-48" },
      cell: (info) => {
        const e = info.row.original;
        return (
          <span className="block space-y-1 text-xs">
            <span className="block text-muted-foreground">Versão {e.verificacao.versao}</span>
            <HashVerificavel hash={e.verificacao.sha256} descricao={`do evento “${e.titulo}”`} caracteres={10} />
            {e.link_oficial && /^https:\/\//.test(e.link_oficial) ? (
              <LinkExterno href={e.link_oficial} className="text-xs">
                Fonte oficial
              </LinkExterno>
            ) : null}
          </span>
        );
      },
    }),
  ];
}

/**
 * Relatório de alertas por período (GET /api/v1/relatorios/alertas e .csv): eventos por tipo,
 * entregas, fontes com status, ressalvas e o hash do conteúdo (mesma consulta → mesmo hash).
 * Cada geração fica registrada pela API: o relatório só é gerado a pedido (período na URL).
 */
export function RelatorioAlertasPeriodo() {
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const chaveUrl = params.toString();
  const { periodo, invalido } = useMemo(() => {
    const p = new URLSearchParams(chaveUrl);
    const inicio = p.get("inicio");
    const fim = p.get("fim");
    if (!inicio && !fim) return { periodo: null, invalido: false };
    const resultado = validarPeriodo(inicio ?? "", fim ?? "");
    return { periodo: resultado.periodo ?? null, invalido: !resultado.periodo };
  }, [chaveUrl]);
  const consulta = useRelatorioAlertas(periodo);
  const relatorio = periodo ? consulta.data : undefined;

  function gerar(novo: { inicio: string; fim: string }) {
    const consultaUrl = new URLSearchParams(novo);
    const ano = new URLSearchParams(chaveUrl).get(PARAMETRO_ANO);
    if (ano) consultaUrl.set(PARAMETRO_ANO, ano);
    router.replace(`${caminho}?${consultaUrl.toString()}`, { scroll: false });
    if (periodo && periodo.inicio === novo.inicio && periodo.fim === novo.fim) consulta.refetch();
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Relatórios"
        titulo="Relatório de alertas por período"
        descricao={
          <>
            Eventos detectados em dados oficiais no período (horário de Brasília), entregas, fontes
            com status e ressalvas, com hash do conteúdo para conferência. O relatório de cada
            dossiê fica na aba “Relatório” do próprio{" "}
            <Link href="/dossies" className="font-medium text-primary underline-offset-4 hover:underline">
              dossiê
            </Link>
            .
          </>
        }
        acoes={
          relatorio && periodo ? (
            <BaixarArquivo
              href={urlRelatorioAlertasCsv(periodo)}
              nome={nomeRelatorioAlertasCsv(periodo)}
              aceitar="text/csv"
              rotulo="Baixar relatório (CSV)"
            />
          ) : null
        }
      />

      <FormularioPeriodo key={periodo ? `${periodo.inicio}|${periodo.fim}` : "padrao"} periodo={periodo} aoGerar={gerar} />

      {invalido ? (
        <EstadoVazio icone={CalendarRange} titulo="Período da URL inválido">
          <p>Escolha datas válidas: a final igual ou posterior à inicial, em até 366 dias.</p>
        </EstadoVazio>
      ) : !periodo ? (
        <EstadoVazio icone={FileChartColumn} titulo="Escolha o período e gere o relatório">
          <p>
            O relatório reúne os eventos da cobertura da organização no período e registra a
            geração (com hash) para auditoria.
          </p>
        </EstadoVazio>
      ) : consulta.isPending ? (
        <div role="status" className="space-y-3">
          <span className="sr-only">Gerando o relatório…</span>
          <CarregandoBloco />
          <CarregandoBloco />
        </div>
      ) : consulta.isError && !relatorio ? (
        <EstadoErro erro={consulta.error} aoTentarNovamente={() => consulta.refetch()} tentando={consulta.isFetching} />
      ) : relatorio ? (
        <ConteudoRelatorio relatorio={relatorio} atualizando={consulta.isFetching} />
      ) : null}
    </div>
  );
}

function FormularioPeriodo({
  periodo,
  aoGerar,
}: {
  periodo: { inicio: string; fim: string } | null;
  aoGerar: (periodo: { inicio: string; fim: string }) => void;
}) {
  const [valores, setValores] = useState(() => periodo ?? periodoPadrao());
  const [erros, setErros] = useState<{ inicio?: string; fim?: string }>({});

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarPeriodo(valores.inicio, valores.fim);
    setErros(resultado.erros);
    if (!resultado.periodo) {
      document.getElementById(resultado.erros.inicio ? "relatorio-inicio" : "relatorio-fim")?.focus();
      return;
    }
    aoGerar(resultado.periodo);
  }

  return (
    <form
      noValidate
      onSubmit={enviar}
      aria-label="Período do relatório"
      className="flex flex-col gap-4 rounded-md border bg-surface p-4 sm:flex-row sm:flex-wrap sm:items-start sm:p-5"
    >
      <Campo id="relatorio-inicio" rotulo="Data inicial" erro={erros.inicio} className="sm:w-48">
        {(controle) => (
          <Input
            {...controle}
            type="date"
            name="inicio"
            value={valores.inicio}
            onChange={(e) => setValores((v) => ({ ...v, inicio: e.target.value }))}
          />
        )}
      </Campo>
      <Campo id="relatorio-fim" rotulo="Data final" erro={erros.fim} className="sm:w-48">
        {(controle) => (
          <Input
            {...controle}
            type="date"
            name="fim"
            value={valores.fim}
            onChange={(e) => setValores((v) => ({ ...v, fim: e.target.value }))}
          />
        )}
      </Campo>
      <Button type="submit" className="sm:mt-6">
        <FileText aria-hidden="true" />
        Gerar relatório
      </Button>
      <p className="w-full text-xs text-muted-foreground">
        Datas no horário de Brasília (America/Sao_Paulo); período máximo de 366 dias.
      </p>
    </form>
  );
}

function ConteudoRelatorio({ relatorio, atualizando }: { relatorio: RelatorioAlertas; atualizando: boolean }) {
  const tiposDoRelatorio = relatorio.eventos_por_tipo;
  const colunas = useMemo(
    () =>
      colunasEventos(
        (codigo) => tiposDoRelatorio.find((t) => t.tipo === codigo)?.descricao ?? codigo,
      ),
    [tiposDoRelatorio],
  );
  const total = relatorio.eventos_por_tipo.reduce((soma, t) => soma + t.quantidade, 0);
  const { entregas } = relatorio;

  return (
    <div className="space-y-6">
      <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-4">
        <Item termo="Período">
          {formatarData(relatorio.inicio)} a {formatarData(relatorio.fim)} ({relatorio.fuso})
        </Item>
        <Item termo="Gerado em">
          <time dateTime={relatorio.gerado_em}>{formatarInstante(relatorio.gerado_em)}</time> (horário de Brasília)
          {atualizando ? " · atualizando…" : ""}
        </Item>
        <Item termo="SHA-256 do conteúdo">
          <HashVerificavel hash={relatorio.sha256} descricao="do relatório" caracteres={16} />
          <span className="block text-xs text-muted-foreground">Mesma consulta e mesmos dados → mesmo hash.</span>
        </Item>
        <Item termo="Eventos no período">{formatarInteiro(total)}</Item>
      </dl>

      <section aria-labelledby="relatorio-ressalvas" className="space-y-2 rounded-md border border-l-[3px] border-l-warning bg-surface p-4">
        <h2 id="relatorio-ressalvas" className="text-base font-semibold leading-6">
          Ressalvas
        </h2>
        <ul aria-label="Ressalvas do relatório" className="list-disc space-y-1 pl-5 text-sm leading-6">
          {relatorio.ressalvas.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section aria-labelledby="relatorio-tipos" className="space-y-3">
          <h2 id="relatorio-tipos" className="text-base font-semibold leading-6">
            Eventos por tipo
          </h2>
          <div role="region" aria-label="Tabela de eventos por tipo" tabIndex={0} className="relative overflow-x-auto rounded-md border bg-surface">
            <table className="w-full border-collapse text-sm">
              <caption className="border-b px-4 py-2.5 text-left text-xs text-muted-foreground">
                Contagens completas por tipo de evento (detectados no período).
              </caption>
              <thead className="bg-surface-muted/60">
                <tr>
                  <th scope="col" className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">
                    Tipo
                  </th>
                  <th scope="col" className="px-4 py-2 text-right text-xs font-semibold text-muted-foreground">
                    Quantidade
                  </th>
                </tr>
              </thead>
              <tbody>
                {relatorio.eventos_por_tipo.map((t) => (
                  <tr key={t.tipo} className="border-b last:border-b-0">
                    <th scope="row" className="px-4 py-2.5 text-left font-normal">
                      {t.descricao}
                    </th>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatarInteiro(t.quantidade)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section aria-labelledby="relatorio-entregas" className="space-y-3">
          <h2 id="relatorio-entregas" className="text-base font-semibold leading-6">
            Entregas no período
          </h2>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border">
            <Item termo="Enviadas">{formatarInteiro(entregas.enviadas)}</Item>
            <Item termo="Pendentes">{formatarInteiro(entregas.pendentes)}</Item>
            <Item termo="Falhas">{formatarInteiro(entregas.falhas)}</Item>
            <Item termo="Canceladas">{formatarInteiro(entregas.canceladas)}</Item>
          </dl>
          <p className="text-xs text-muted-foreground">
            Escopo: {entregas.escopo === "organizacao" ? "todas as entregas da organização" : "apenas as suas assinaturas"}.
          </p>
        </section>
      </div>

      <section aria-labelledby="relatorio-fontes" className="space-y-3">
        <h2 id="relatorio-fontes" className="text-base font-semibold leading-6">
          Fontes
        </h2>
        <TabelaDados
          colunas={COLUNAS_FONTES}
          dados={relatorio.fontes}
          idDaLinha={(f) => f.codigo}
          legenda="Fontes de que os tipos de evento dependem, com status e última sincronização bem-sucedida (horário de Brasília)."
          rotuloRegiao="Tabela de fontes do relatório (role horizontalmente para ver todas as colunas)"
        />
      </section>

      <section aria-labelledby="relatorio-eventos" className="space-y-3">
        <h2 id="relatorio-eventos" className="text-base font-semibold leading-6">
          Eventos
        </h2>
        {relatorio.eventos.length === 0 ? (
          <EstadoVazio titulo="Nenhum evento detectado no período">
            <p>Ausência de eventos não significa ausência de fatos: veja as ressalvas e o status das fontes.</p>
          </EstadoVazio>
        ) : (
          <TabelaDados
            colunas={colunas}
            dados={relatorio.eventos}
            idDaLinha={(e) => e.id}
            legenda={`Eventos detectados no período, na ordem de detecção. ${formatarInteiro(relatorio.eventos.length)} exibidos${relatorio.eventos_truncados ? " (lista limitada a 500; as contagens por tipo são completas)" : ""}.`}
            rotuloRegiao="Tabela de eventos do relatório (role horizontalmente para ver todas as colunas)"
          />
        )}
      </section>

      <NotaFonte
        fonte={relatorio.fontes.map((f) => f.nome).join("; ") || "fontes oficiais do catálogo"}
        atualizadoEm={relatorio.gerado_em}
        rotuloAtualizacao="Gerado em"
        cobertura="municípios vinculados à organização e município de referência"
      />
    </div>
  );
}
