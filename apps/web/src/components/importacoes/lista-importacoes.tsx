"use client";

import { ArrowLeft, Building2, FileInput } from "lucide-react";
import Link from "next/link";

import { CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { HashVerificavel } from "@/components/dados/hash";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { podeEnviarImportacoes, podeRevisarImportacoes, useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { useIntegracoes } from "@/lib/consultas";
import { formatarInstante, formatarInteiro } from "@/lib/formatacao";
import { urlLote, useLotes, type LoteImportacao } from "@/lib/importacoes";
import { rotuloModelo } from "@/lib/modelos-importacao";

import { FormularioEnvioImportacao } from "./formulario-envio";
import { StatusLote } from "./rotulos";

const coluna = criarColunas<LoteImportacao>();
const SEM_LOTES: LoteImportacao[] = [];

/** Aviso permanente do fluxo de importação. */
export function AvisoImportacao() {
  return (
    <Alert variant="info" titulo="Nada é publicado automaticamente">
      O arquivo fica em uma área de preparação privada da organização. Depois do mapeamento e da
      validação, uma pessoa com permissão de administração aprova ou rejeita o lote, com nota. A
      aprovação registra a revisão humana; os dados não são misturados aos dados oficiais
      sincronizados nem publicados no portal.
    </Alert>
  );
}

function colunas(nomeFonte: (codigo: string) => string): ColunasTabela<LoteImportacao> {
  return [
    coluna.accessor("arquivo", {
      header: "Arquivo",
      meta: { cabecalhoDaLinha: true, classe: "min-w-56 max-w-sm" },
      cell: (info) => {
        const lote = info.row.original;
        return (
          <span className="block space-y-0.5">
            <Link
              href={urlLote(lote.id)}
              className="break-all font-medium text-primary underline-offset-4 hover:underline"
            >
              {lote.arquivo}
            </Link>
            <span className="block text-xs text-muted-foreground">{rotuloModelo(lote.modelo)}</span>
          </span>
        );
      },
    }),
    coluna.accessor("fonte", {
      header: "Fonte oficial",
      meta: { classe: "min-w-40" },
      cell: (info) => nomeFonte(info.getValue()),
    }),
    coluna.accessor("status", {
      header: "Status",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => <StatusLote status={info.getValue()} />,
    }),
    coluna.accessor("linhas", {
      header: "Linhas",
      meta: { numerico: true },
      cell: (info) => formatarInteiro(info.getValue()),
    }),
    coluna.accessor("erros", {
      header: "Com erro",
      meta: { numerico: true },
      cell: (info) => formatarInteiro(info.getValue()),
    }),
    coluna.accessor("duplicadas", {
      header: "Duplicadas",
      meta: { numerico: true },
      cell: (info) => formatarInteiro(info.getValue()),
    }),
    coluna.accessor("sha256", {
      header: "SHA-256",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => (
        <HashVerificavel hash={info.getValue()} descricao={`do arquivo ${info.row.original.arquivo}`} caracteres={10} />
      ),
    }),
    coluna.accessor("criado_em", {
      header: "Recebido em",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => <time dateTime={info.getValue()}>{formatarInstante(info.getValue())}</time>,
    }),
  ];
}

/**
 * Importações oficiais da organização (GET /api/v1/importacoes, até 100, mais recentes primeiro)
 * e envio de um novo CSV. Fica dentro da Central de integrações: é a via de importação manual
 * das fontes do catálogo sem API verificada (SISLOG/Goiás, FNS, InvestSUS).
 */
export function ListaImportacoes() {
  const sessao = useSessaoAtiva();
  const temOrganizacao = Boolean(sessao.organizacao_ativa);
  const enviar = podeEnviarImportacoes(sessao);
  const revisar = podeRevisarImportacoes(sessao);
  const consulta = useLotes(temOrganizacao);
  const integracoes = useIntegracoes();
  const lotes = consulta.data ?? SEM_LOTES;
  const nomeFonte = (codigo: string) =>
    integracoes.data?.find((f) => f.codigo === codigo)?.nome ?? codigo;

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Central de integrações"
        titulo="Importações oficiais"
        descricao={
          <>
            Arquivos CSV obtidos nas fontes oficiais sem API verificada (emendas estaduais de Goiás,
            repasses do FNS e propostas do InvestSUS): envio, mapeamento de colunas, relatório de
            validação com erros por campo e duplicidades, e revisão humana.
          </>
        }
        acoes={
          <Link href="/integracoes" className={buttonVariants({ variant: "secondary" })}>
            <ArrowLeft aria-hidden="true" />
            Central de integrações
          </Link>
        }
      />

      <AvisoImportacao />

      {!temOrganizacao ? (
        <EstadoVazio icone={Building2} titulo="Selecione uma organização">
          <p>As importações pertencem a uma organização. Escolha a organização ativa no cabeçalho.</p>
        </EstadoVazio>
      ) : (
        <>
          {enviar ? (
            <section aria-labelledby="importacao-novo" className="space-y-3 rounded-md border bg-surface p-4 sm:p-5">
              <h2 id="importacao-novo" className="text-base font-semibold leading-6">
                Enviar arquivo oficial
              </h2>
              <FormularioEnvioImportacao fontes={integracoes.data} />
            </section>
          ) : (
            <Alert variant="info" titulo="Acesso somente para consulta">
              Seu papel nesta organização permite consultar as importações, mas não enviar arquivos,
              mapear colunas nem revisar lotes.
            </Alert>
          )}
          {enviar && !revisar ? (
            <p className="text-sm text-muted-foreground">
              A aprovação ou rejeição dos lotes é feita pela administração da organização.
            </p>
          ) : null}

          <section aria-labelledby="importacao-lotes" className="space-y-3">
            <h2 id="importacao-lotes" className="text-base font-semibold leading-6">
              Lotes recebidos
            </h2>
            {consulta.isPending ? (
              <CarregandoTabela rotulo="Carregando lotes de importação…" colunas={6} />
            ) : consulta.isError && !consulta.data ? (
              <EstadoErro
                erro={consulta.error}
                aoTentarNovamente={() => consulta.refetch()}
                tentando={consulta.isFetching}
              />
            ) : lotes.length === 0 ? (
              <EstadoVazio icone={FileInput} titulo="Nenhum lote de importação nesta organização">
                <p>
                  Nenhum arquivo foi enviado. Os dados dessas fontes não aparecem no sistema até
                  que um arquivo oficial seja importado e revisado.
                </p>
              </EstadoVazio>
            ) : (
              <TabelaDados
                colunas={colunas(nomeFonte)}
                dados={lotes}
                idDaLinha={(lote) => lote.id}
                legenda={`Lotes de importação da organização ativa, do mais recente para o mais antigo (até 100). Conteúdo privado da organização. ${formatarInteiro(lotes.length)} ${lotes.length === 1 ? "lote exibido" : "lotes exibidos"}; horários de Brasília.`}
                rotuloRegiao="Tabela de lotes de importação (role horizontalmente para ver todas as colunas)"
              />
            )}
            <NotaFonte
              fonte="arquivos oficiais enviados pela organização (fonte indicada em cada lote)"
              atualizadoEm={consulta.data ? (lotes[0]?.criado_em ?? null) : undefined}
              rotuloAtualizacao="Último envio"
              cobertura="somente os lotes desta organização, em área de preparação"
            />
          </section>
        </>
      )}
    </div>
  );
}
