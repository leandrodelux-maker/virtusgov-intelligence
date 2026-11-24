"use client";

import {
  ArrowLeft,
  ClipboardList,
  FileSearch,
  FileText,
  FileWarning,
  ListChecks,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useId, useState, type ReactNode } from "react";

import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { podeEditarDossies, useSessaoAtiva } from "@/components/shell/contexto";
import { useAnoSelecionado } from "@/components/shell/seletor-exercicio";
import { ListaAbas, PainelAba, type Aba } from "@/components/ui/abas";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ErroApi } from "@/lib/api";
import { useEmenda } from "@/lib/consultas";
import { useDossie, type RelatorioDossie } from "@/lib/dossies";
import { comAno } from "@/lib/exercicio";
import { formatarCnpj, formatarInstante, NAO_INFORMADO } from "@/lib/formatacao";

import { AbaDocumentos } from "./aba-documentos";
import { AbaElegibilidade } from "./aba-elegibilidade";
import { AbaExecucao } from "./aba-execucao";
import { AbaPlano } from "./aba-plano";
import { AbaRelatorio } from "./aba-relatorio";
import { StatusDossie, StatusPlano } from "./rotulos";

const ABAS = ["documentos", "plano", "elegibilidade", "execucao", "relatorio"] as const;
type IdAba = (typeof ABAS)[number];
const PARAMETRO_ABA = "aba";

function abaValida(valor: string | null): IdAba {
  return ABAS.find((aba) => aba === valor) ?? "documentos";
}

function Selo({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-sm bg-surface-muted px-1.5 text-xs leading-5 tabular-nums text-muted-foreground">
      <span className="sr-only">(</span>
      {children}
      <span className="sr-only">)</span>
    </span>
  );
}

function Item({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {termo}
      </dt>
      <dd className="mt-1.5 break-words text-sm">{children}</dd>
    </div>
  );
}

/** Dossiê completo (GET /api/v1/dossies/{id}): documentos, plano, matriz, execução e relatório. */
export function DetalheDossie({ id }: { id: string }) {
  const ano = useAnoSelecionado();
  const consulta = useDossie(id);
  const voltar = (
    <Link
      href={comAno("/dossies", ano)}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      Voltar aos dossiês
    </Link>
  );

  if (consulta.isPending) {
    return (
      <div className="space-y-6">
        {voltar}
        <CarregandoBloco rotulo="Carregando o dossiê…" />
        <CarregandoBloco />
      </div>
    );
  }

  if (consulta.isError && !consulta.data) {
    const naoEncontrado =
      consulta.error instanceof ErroApi && [404, 422].includes(consulta.error.status);
    return (
      <div className="space-y-6">
        {voltar}
        {naoEncontrado ? (
          <EstadoVazio icone={FileSearch} titulo="Dossiê não encontrado">
            <p>
              O dossiê não existe na organização ativa ou o endereço está incorreto. Dossiês de
              outras organizações não são acessíveis.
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
    <div className="space-y-6">
      {voltar}
      <Conteudo relatorio={consulta.data} />
    </div>
  );
}

function VinculoEmenda({ emendaId }: { emendaId: string }) {
  const emenda = useEmenda(emendaId);
  const rotulo = emenda.data ? `Emenda ${emenda.data.codigo} (${emenda.data.ano})` : "Ver emenda vinculada";
  return (
    <Link href={`/emendas/${emendaId}`} className="text-primary underline-offset-4 hover:underline">
      {rotulo}
    </Link>
  );
}

function Conteudo({ relatorio }: { relatorio: RelatorioDossie }) {
  const sessao = useSessaoAtiva();
  const editar = podeEditarDossies(sessao);
  const caminho = usePathname();
  const params = useSearchParams();
  const idBase = useId();
  // aba em estado local (troca imediata) e espelhada na URL sem nova navegação
  const [ativa, setAtiva] = useState<IdAba>(() => abaValida(params.get(PARAMETRO_ABA)));
  const { dossie, documentos, matriz, ressalvas } = relatorio;

  function selecionar(aba: IdAba) {
    setAtiva(aba);
    const novos = new URLSearchParams(window.location.search);
    if (aba === "documentos") novos.delete(PARAMETRO_ABA);
    else novos.set(PARAMETRO_ABA, aba);
    const consulta = novos.toString();
    window.history.replaceState(null, "", consulta ? `${caminho}?${consulta}` : caminho);
  }

  function verRessalvas() {
    selecionar("relatorio");
    // o painel só deixa de estar oculto depois da renderização
    window.requestAnimationFrame(() => document.getElementById(`${idBase}-ressalvas`)?.focus());
  }

  const abas: Aba<IdAba>[] = [
    { id: "documentos", rotulo: "Documentos", icone: FileText, selo: <Selo>{documentos.length}</Selo> },
    { id: "plano", rotulo: "Plano de trabalho", icone: ClipboardList },
    { id: "elegibilidade", rotulo: "Elegibilidade", icone: ListChecks, selo: <Selo>{matriz.length}</Selo> },
    { id: "execucao", rotulo: "Execução", icone: Wallet },
    { id: "relatorio", rotulo: "Relatório", icone: FileWarning, selo: <Selo>{ressalvas.length}</Selo> },
  ];

  return (
    <>
      <CabecalhoPagina
        className="mb-0 lg:mb-0"
        secao="Dossiê"
        titulo={dossie.titulo}
        descricao="Processo documental privado da organização. Registra evidências, revisões e lançamentos; não autoriza despesas."
      />

      <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-3">
        <Item termo="Status do dossiê">
          <StatusDossie status={dossie.status} />
        </Item>
        <Item termo="Plano de trabalho">
          <StatusPlano status={relatorio.plano_status} />
        </Item>
        <Item termo="Emenda vinculada">
          {dossie.emenda_id ? (
            <VinculoEmenda emendaId={dossie.emenda_id} />
          ) : (
            <span className="text-muted-foreground">Sem emenda vinculada</span>
          )}
        </Item>
        <Item termo="Exercício">
          {dossie.ano ?? <span className="text-muted-foreground">{NAO_INFORMADO}</span>}
        </Item>
        <Item termo="CNPJ do favorecido">
          {dossie.cnpj_favorecido ? (
            formatarCnpj(dossie.cnpj_favorecido)
          ) : (
            <span className="text-muted-foreground">{NAO_INFORMADO}</span>
          )}
        </Item>
        <Item termo="Criado em">
          <time dateTime={dossie.criado_em}>{formatarInstante(dossie.criado_em)}</time>
          <span className="text-muted-foreground"> (horário de Brasília)</span>
        </Item>
      </dl>

      {ressalvas.length > 0 ? (
        <Alert
          variant="aviso"
          titulo={`${ressalvas.length} ${ressalvas.length === 1 ? "ressalva" : "ressalvas"} no relatório deste dossiê`}
        >
          <p>
            O dossiê é subsídio técnico: nenhuma tela autoriza despesa. Consulte as ressalvas antes
            de qualquer decisão.
          </p>
          <Button variant="link" size="sm" className="mt-1" onClick={verRessalvas}>
            Ver ressalvas
          </Button>
        </Alert>
      ) : null}

      {!editar ? (
        <Alert variant="info" titulo="Acesso somente para consulta">
          Seu papel nesta organização permite consultar este dossiê, mas não registrar documentos,
          planos, revisões, lançamentos ou conciliações.
        </Alert>
      ) : null}

      <div>
        <ListaAbas
          idBase={idBase}
          rotulo="Seções do dossiê"
          abas={abas}
          ativa={ativa}
          aoSelecionar={selecionar}
        />
        <PainelAba idBase={idBase} id="documentos" ativa={ativa === "documentos"}>
          <AbaDocumentos dossieId={dossie.id} documentos={documentos} editar={editar} />
        </PainelAba>
        <PainelAba idBase={idBase} id="plano" ativa={ativa === "plano"}>
          <AbaPlano
            dossieId={dossie.id}
            planoStatus={relatorio.plano_status}
            documentos={documentos}
            editar={editar}
          />
        </PainelAba>
        <PainelAba idBase={idBase} id="elegibilidade" ativa={ativa === "elegibilidade"}>
          <AbaElegibilidade
            dossieId={dossie.id}
            matriz={matriz}
            documentos={documentos}
            editar={editar}
          />
        </PainelAba>
        <PainelAba idBase={idBase} id="execucao" ativa={ativa === "execucao"}>
          <AbaExecucao
            dossieId={dossie.id}
            documentos={documentos}
            valores={relatorio.valores}
            temEmenda={Boolean(dossie.emenda_id)}
            editar={editar}
          />
        </PainelAba>
        <PainelAba idBase={idBase} id="relatorio" ativa={ativa === "relatorio"}>
          <AbaRelatorio relatorio={relatorio} idRessalvas={`${idBase}-ressalvas`} />
        </PainelAba>
      </div>
    </>
  );
}
