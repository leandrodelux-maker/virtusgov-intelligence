"use client";

import { Building2, FolderPlus, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { podeEditarDossies, useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { useDossies, type Dossie } from "@/lib/dossies";
import { formatarCnpj, formatarInstante, NAO_INFORMADO } from "@/lib/formatacao";

import { DialogoNovoDossie } from "./dialogo-novo-dossie";
import { StatusDossie } from "./rotulos";

const coluna = criarColunas<Dossie>();
const SEM_DOSSIES: Dossie[] = [];

const COLUNAS: ColunasTabela<Dossie> = [
  coluna.accessor("titulo", {
    header: "Título",
    meta: { cabecalhoDaLinha: true, classe: "min-w-56" },
    cell: (info) => (
      <Link
        href={`/dossies/${info.row.original.id}`}
        className="font-medium text-primary underline-offset-4 hover:underline"
      >
        {info.getValue()}
      </Link>
    ),
  }),
  coluna.accessor("emenda_id", {
    header: "Emenda e exercício",
    meta: { classe: "min-w-40" },
    cell: (info) => {
      const dossie = info.row.original;
      return (
        <span className="block">
          {dossie.emenda_id ? (
            <Link
              href={`/emendas/${dossie.emenda_id}`}
              className="text-primary underline-offset-4 hover:underline"
            >
              Emenda vinculada
            </Link>
          ) : (
            <span className="text-muted-foreground">Sem emenda vinculada</span>
          )}
          <span className="block text-xs text-muted-foreground">
            {dossie.ano ? `Exercício ${dossie.ano}` : "Exercício não informado"}
          </span>
        </span>
      );
    },
  }),
  coluna.accessor("cnpj_favorecido", {
    header: "CNPJ do favorecido",
    meta: { classe: "whitespace-nowrap tabular-nums" },
    cell: (info) => {
      const cnpj = info.getValue();
      return cnpj ? formatarCnpj(cnpj) : <span className="text-muted-foreground">{NAO_INFORMADO}</span>;
    },
  }),
  coluna.accessor("status", {
    header: "Status",
    cell: (info) => <StatusDossie status={info.getValue()} />,
  }),
  coluna.accessor("criado_em", {
    header: "Criado em",
    meta: { classe: "whitespace-nowrap" },
    cell: (info) => <time dateTime={info.getValue()}>{formatarInstante(info.getValue())}</time>,
  }),
];

/**
 * Dossiês da organização ativa (GET /api/v1/dossies, até 200, mais recentes primeiro). Criar
 * exige permissão de escrita de dados; leitores apenas consultam.
 */
export function ListaDossies() {
  const sessao = useSessaoAtiva();
  const temOrganizacao = Boolean(sessao.organizacao_ativa);
  const editar = podeEditarDossies(sessao);
  const consulta = useDossies(temOrganizacao);
  const [criando, setCriando] = useState(false);
  const dossies = consulta.data ?? SEM_DOSSIES;

  const botaoNovo = editar ? (
    <Button onClick={() => setCriando(true)} aria-haspopup="dialog">
      <Plus aria-hidden="true" />
      Novo dossiê
    </Button>
  ) : null;

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Gestão"
        titulo="Dossiês de recursos"
        descricao={
          <>
            Processo documental privado da organização: documentos versionados com hash SHA-256,
            plano de trabalho (com metas e elementos de despesa), matriz de elegibilidade,
            lançamentos locais e conciliação manual. O plano de trabalho é registrado dentro de
            cada dossiê. Nenhuma tela autoriza despesa: o relatório lista as ressalvas.
          </>
        }
        acoes={botaoNovo}
      />

      {!temOrganizacao ? (
        <EstadoVazio icone={Building2} titulo="Selecione uma organização">
          <p>Os dossiês pertencem a uma organização. Escolha a organização ativa no cabeçalho.</p>
        </EstadoVazio>
      ) : (
        <section aria-labelledby="dossies-resultados" className="space-y-3">
          <h2 id="dossies-resultados" className="sr-only">
            Dossiês da organização
          </h2>
          {!editar ? (
            <Alert variant="info" titulo="Acesso somente para consulta">
              Seu papel nesta organização permite consultar os dossiês, mas não registrar
              documentos, revisões ou lançamentos.
            </Alert>
          ) : null}
          {consulta.isPending ? (
            <CarregandoTabela rotulo="Carregando dossiês…" colunas={5} />
          ) : consulta.isError && !consulta.data ? (
            <EstadoErro
              erro={consulta.error}
              aoTentarNovamente={() => consulta.refetch()}
              tentando={consulta.isFetching}
            />
          ) : dossies.length === 0 ? (
            <EstadoVazio
              icone={FolderPlus}
              titulo="Nenhum dossiê nesta organização"
              acao={
                editar ? (
                  <Button variant="secondary" size="sm" onClick={() => setCriando(true)}>
                    <Plus aria-hidden="true" />
                    Criar o primeiro dossiê
                  </Button>
                ) : null
              }
            >
              <p>
                Um dossiê reúne a proposta, o plano de trabalho, pareceres, portarias, extratos e
                comprovantes de um recurso, com a revisão de elegibilidade das despesas.
              </p>
              {editar ? null : (
                <p>Peça a quem tem permissão de edição na organização para criar um dossiê.</p>
              )}
            </EstadoVazio>
          ) : (
            <TabelaDados
              colunas={COLUNAS}
              dados={dossies}
              idDaLinha={(dossie) => dossie.id}
              legenda={`Dossiês da organização ativa, do mais recente para o mais antigo (até 200). Conteúdo privado da organização. ${dossies.length} ${dossies.length === 1 ? "dossiê exibido" : "dossiês exibidos"}; horários de Brasília.`}
              rotuloRegiao="Tabela de dossiês (role horizontalmente para ver todas as colunas)"
            />
          )}
        </section>
      )}

      {editar ? <DialogoNovoDossie aberto={criando} aoFechar={() => setCriando(false)} /> : null}
    </div>
  );
}
