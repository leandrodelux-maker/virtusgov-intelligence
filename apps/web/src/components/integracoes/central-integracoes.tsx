"use client";

import { FileInput, History, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState } from "react";

import { CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { LinkExterno } from "@/components/ui/link-externo";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import {
  FONTE_CGU,
  rotuloAutenticacao,
  rotuloStatusFonte,
  useIntegracoes,
  type Integracao,
  type Sincronizacao,
} from "@/lib/consultas";
import { formatarInstante, formatarInteiro } from "@/lib/formatacao";

import { DialogoSincronizar } from "./dialogo-sincronizar";
import { HistoricoExecucoes } from "./historico-execucoes";
import { StatusExecucao, StatusFonte } from "./rotulos";

const coluna = criarColunas<Integracao>();
const SEM_INTEGRACOES: Integracao[] = [];

/** Por que a sincronização manual não está disponível para esta fonte. */
function motivoIndisponivel(integracao: Integracao): string | null {
  if (integracao.sincronizacao_disponivel) return null;
  if (integracao.status !== "ativo") {
    const base = `Indisponível: fonte “${rotuloStatusFonte(integracao.status).toLowerCase()}”.`;
    return integracao.codigo === FONTE_CGU
      ? `${base} Quando ativa, exigirá o ano das emendas.`
      : base;
  }
  return "Indisponível: sem rotina de sincronização nesta versão.";
}

function BotaoSincronizar({
  integracao,
  aoSolicitar,
}: {
  integracao: Integracao;
  aoSolicitar: (integracao: Integracao) => void;
}) {
  const idMotivo = useId();
  const motivo = motivoIndisponivel(integracao);
  return (
    <span className="flex flex-col items-start gap-1">
      <Button
        size="sm"
        variant="secondary"
        aria-disabled={motivo ? true : undefined}
        aria-describedby={motivo ? idMotivo : undefined}
        aria-label={`Sincronizar ${integracao.nome}`}
        onClick={() => {
          if (!motivo) aoSolicitar(integracao);
        }}
      >
        <RefreshCw aria-hidden="true" />
        Sincronizar
      </Button>
      {motivo ? (
        <>
          <span aria-hidden="true" className="text-xs leading-4 text-muted-foreground">
            {integracao.status !== "ativo" ? "Requer fonte ativa" : "Sem rotina nesta versão"}
          </span>
          <span id={idMotivo} className="sr-only">
            {motivo}
          </span>
        </>
      ) : null}
    </span>
  );
}

function colunasIntegracoes({
  admin,
  aoVerHistorico,
  aoSincronizar,
}: {
  admin: boolean;
  aoVerHistorico: (integracao: Integracao) => void;
  aoSincronizar: (integracao: Integracao) => void;
}): ColunasTabela<Integracao> {
  return [
    coluna.accessor("nome", {
      header: "Fonte",
      meta: { cabecalhoDaLinha: true, classe: "min-w-56" },
      cell: (info) => {
        const fonte = info.row.original;
        return (
          <span className="block space-y-0.5">
            <span className="block font-medium">{fonte.nome}</span>
            <span className="block text-xs text-muted-foreground">{fonte.orgao}</span>
            {fonte.observacoes ? (
              <span className="block text-xs text-muted-foreground">{fonte.observacoes}</span>
            ) : null}
            <LinkExterno href={fonte.documentacao} className="text-xs">
              Documentação
            </LinkExterno>
          </span>
        );
      },
    }),
    coluna.accessor("status", {
      header: "Status",
      meta: { classe: "min-w-36" },
      cell: (info) => {
        const fonte = info.row.original;
        return (
          <span className="block space-y-1">
            <StatusFonte status={fonte.status} />
            <span className="block text-xs text-muted-foreground">
              {fonte.contrato_verificado_em
                ? `Contrato verificado em ${formatarInstante(fonte.contrato_verificado_em)}`
                : "Contrato não verificado"}
            </span>
          </span>
        );
      },
    }),
    coluna.accessor("autenticacao", {
      header: "Autenticação",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => rotuloAutenticacao(info.getValue()),
    }),
    coluna.accessor("ultima_sincronizacao_sucesso", {
      header: "Última sincronização com sucesso",
      meta: { classe: "min-w-36" },
      cell: (info) => {
        const valor = info.getValue();
        return valor ? (
          <time dateTime={valor}>{formatarInstante(valor)}</time>
        ) : (
          <span className="text-muted-foreground">Nenhuma</span>
        );
      },
    }),
    coluna.accessor("ultima_execucao", {
      header: "Última execução",
      meta: { classe: "min-w-56" },
      cell: (info) => {
        const execucao = info.getValue();
        if (!execucao) return <span className="text-muted-foreground">Nenhuma execução</span>;
        return (
          <span className="block space-y-1 text-xs leading-5">
            <span className="flex flex-wrap items-center gap-2">
              <StatusExecucao status={execucao.status} />
              <time dateTime={execucao.iniciada_em} className="text-muted-foreground">
                {formatarInstante(execucao.iniciada_em)}
              </time>
            </span>
            <span className="block text-muted-foreground">
              {formatarInteiro(execucao.vistos)} vistos · {formatarInteiro(execucao.novos)} novos ·{" "}
              {formatarInteiro(execucao.alterados)} alterados ·{" "}
              {formatarInteiro(execucao.inalterados)} inalterados
            </span>
            {execucao.erro ? (
              <span className="block break-words text-danger">Erro: {execucao.erro}</span>
            ) : null}
          </span>
        );
      },
    }),
    coluna.display({
      id: "acoes",
      header: "Ações",
      meta: { classe: "min-w-40" },
      cell: (info) => {
        const fonte = info.row.original;
        return (
          <span className="flex flex-col items-start gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => aoVerHistorico(fonte)}
              aria-label={`Histórico de execuções: ${fonte.nome}`}
              aria-haspopup="dialog"
            >
              <History aria-hidden="true" />
              Histórico
            </Button>
            {admin ? <BotaoSincronizar integracao={fonte} aoSolicitar={aoSincronizar} /> : null}
          </span>
        );
      },
    }),
  ] as ColunasTabela<Integracao>;
}

/**
 * Central de integrações (GET /api/v1/integracoes): status real de cada fonte oficial,
 * autenticação, documentação, última sincronização e execuções. A sincronização manual é
 * restrita à administração da plataforma.
 */
export function CentralIntegracoes() {
  const sessao = useSessaoAtiva();
  const admin = sessao.usuario.admin_plataforma;
  const consulta = useIntegracoes();
  const [codigoHistorico, setCodigoHistorico] = useState<string | null>(null);
  const [codigoSincronizar, setCodigoSincronizar] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ texto: string; enfileirado: boolean } | null>(null);

  const integracoes = consulta.data ?? SEM_INTEGRACOES;
  const colunas = useMemo(
    () =>
      colunasIntegracoes({
        admin,
        aoVerHistorico: (fonte) => setCodigoHistorico(fonte.codigo),
        aoSincronizar: (fonte) => {
          setResultado(null);
          setCodigoSincronizar(fonte.codigo);
        },
      }),
    [admin],
  );

  const contagem = (status: string) => integracoes.filter((f) => f.status === status).length;
  const historico = integracoes.find((f) => f.codigo === codigoHistorico) ?? null;
  const sincronizar = integracoes.find((f) => f.codigo === codigoSincronizar) ?? null;

  function concluir(resposta: Sincronizacao, fonte: Integracao) {
    setCodigoSincronizar(null);
    setResultado({ texto: `${fonte.nome}: ${resposta.mensagem}`, enfileirado: resposta.enfileirado });
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Plataforma"
        titulo="Central de integrações"
        descricao="Catálogo das fontes oficiais com o status verificado de cada contrato, a última sincronização e o histórico de execuções. Nenhuma tela consulta a fonte externa em tempo real: os dados vêm da base consolidada."
        acoes={
          <Link href="/integracoes/importacoes" className={buttonVariants({ variant: "secondary" })}>
            <FileInput aria-hidden="true" />
            Importações oficiais
          </Link>
        }
      />

      {resultado ? (
        <Alert variant={resultado.enfileirado ? "sucesso" : "info"} titulo="Solicitação registrada">
          {resultado.texto}
        </Alert>
      ) : null}

      {consulta.isPending ? (
        <CarregandoTabela rotulo="Carregando integrações…" colunas={5} />
      ) : consulta.isError && !consulta.data ? (
        <EstadoErro
          erro={consulta.error}
          aoTentarNovamente={() => consulta.refetch()}
          tentando={consulta.isFetching}
        />
      ) : integracoes.length === 0 ? (
        <EstadoVazio titulo="Nenhuma fonte cadastrada no catálogo" />
      ) : (
        <>
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <div className="flex gap-1.5">
              <dt className="text-muted-foreground">Fontes no catálogo:</dt>
              <dd className="font-semibold tabular-nums">{integracoes.length}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="text-muted-foreground">Ativas:</dt>
              <dd className="font-semibold tabular-nums">{contagem("ativo")}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="text-muted-foreground">Não verificadas:</dt>
              <dd className="font-semibold tabular-nums">{contagem("nao_verificado")}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="text-muted-foreground">Desativadas:</dt>
              <dd className="font-semibold tabular-nums">{contagem("desativado")}</dd>
            </div>
          </dl>
          <TabelaDados
            colunas={colunas}
            dados={integracoes}
            idDaLinha={(fonte) => fonte.codigo}
            legenda="Fontes oficiais de dados, status do contrato e sincronizações (horário de Brasília). “Não verificada” indica fonte cujo contrato ou credencial ainda não foi validado: nenhum dado dela é exibido."
            rotuloRegiao="Tabela de integrações (role horizontalmente para ver todas as colunas)"
          />
          {admin ? null : (
            <p className="text-xs text-muted-foreground">
              A solicitação manual de sincronização é restrita à administração da plataforma.
            </p>
          )}
        </>
      )}

      <HistoricoExecucoes integracao={historico} aoFechar={() => setCodigoHistorico(null)} />
      {admin ? (
        <DialogoSincronizar
          integracao={sincronizar}
          aoFechar={() => setCodigoSincronizar(null)}
          aoConcluir={concluir}
        />
      ) : null}
    </div>
  );
}
