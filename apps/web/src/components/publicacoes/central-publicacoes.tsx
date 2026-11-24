"use client";

import { ArrowLeft, CircleCheck, CircleDashed, FilePlus2, FolderOpen, Globe, Send, ShieldCheck, Undo2, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { HashVerificavel } from "@/components/dados/hash";
import { SeloSituacao } from "@/components/configuracoes/rotulos";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import {
  podeAprovarPublicacao,
  podePrepararPublicacao,
  useSessaoAtiva,
} from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { DialogoConfirmacao } from "@/components/ui/dialogo-confirmacao";
import { Select } from "@/components/ui/select";
import { Campo, TextField } from "@/components/ui/text-field";
import { Textarea } from "@/components/ui/textarea";
import { problemaDe, type ProblemaApi } from "@/lib/api";
import { useAcaoPublicacao, useCriarPublicacao, usePublicacoes, type AcaoPublicacao, type Publicacao } from "@/lib/conta";
import { useDossies } from "@/lib/dossies";
import { formatarInstante } from "@/lib/formatacao";
import { descreverStatusPublicacao, linhaDoTempoPublicacao } from "@/lib/regras-saas";
import { cn } from "@/lib/utils";

import { ProjecaoPublicada } from "./projecao-publicada";

/**
 * Erros das ações explicados: 403 `aprovacao_pelo_autor` (regra dos quatro olhos) e o 409 da
 * rejeição — o servidor também recusa a rejeição feita por quem preparou a publicação.
 */
export function problemaPublicacao(erro: unknown, acao: AcaoPublicacao | null): ProblemaApi {
  const problema = problemaDe(erro);
  if (problema.codigo === "aprovacao_pelo_autor") {
    return {
      ...problema,
      detalhe:
        "Você preparou esta publicação. Pela regra dos quatro olhos, a aprovação precisa ser feita por outra pessoa com permissão de aprovar.",
    };
  }
  if (acao === "rejeitar" && problema.status === 409) {
    return {
      ...problema,
      detalhe: `${problema.detalhe} Se foi você quem preparou a publicação, a rejeição também precisa ser feita por outra pessoa.`,
    };
  }
  return problema;
}

const SUCESSO: Record<AcaoPublicacao, string> = {
  enviar: "Publicação enviada à revisão.",
  aprovar: "Publicação aprovada: já está visível no portal público.",
  rejeitar: "Publicação rejeitada: não foi publicada.",
  retirar: "Publicação retirada do portal público.",
};

/**
 * Publicações do portal público (etapa 14): rascunho a partir de um dossiê (projeção congelada
 * pelo servidor), prévia idêntica ao portal, envio à revisão, aprovação/rejeição por OUTRA
 * pessoa (403 `aprovacao_pelo_autor`) e retirada; linha do tempo de status. A publicação
 * selecionada fica na URL (?publicacao=).
 */
export function CentralPublicacoes() {
  const sessao = useSessaoAtiva();
  const podePreparar = podePrepararPublicacao(sessao);
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const selecionadaId = params.get("publicacao");
  const publicacoes = usePublicacoes();
  const [criando, setCriando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const selecionada = publicacoes.data?.find((p) => p.id === selecionadaId) ?? null;

  function selecionar(id: string) {
    router.replace(`${caminho}?publicacao=${encodeURIComponent(id)}`, { scroll: false });
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Configurações"
        titulo="Publicações do portal público"
        descricao="Resumos de dossiês para o portal público da organização. O fluxo é rascunho → revisão → aprovação por outra pessoa; só a projeção mostrada na prévia é publicada."
        acoes={
          <>
            <Link href="/configuracoes" className={buttonVariants({ variant: "secondary" })}>
              <ArrowLeft aria-hidden="true" />
              Configurações
            </Link>
            {podePreparar && sessao.organizacao_ativa ? (
              <Button onClick={() => setCriando(true)}>
                <FilePlus2 aria-hidden="true" />
                Novo rascunho
              </Button>
            ) : null}
          </>
        }
      />
      <Alert variant="info" titulo="O que nunca é publicado">
        Documentos, arquivos, hashes de documentos, lançamentos locais, justificativas internas e nomes de pessoas não
        entram na projeção. Quem prepara uma publicação não pode aprová-la.
      </Alert>
      {aviso ? (
        <Alert variant="sucesso" titulo="Feito">
          {aviso}
        </Alert>
      ) : null}

      {!sessao.organizacao_ativa ? (
        <EstadoVazio titulo="Selecione uma organização">
          <p>As publicações são da organização ativa. Escolha a organização no cabeçalho.</p>
        </EstadoVazio>
      ) : publicacoes.isPending ? (
        <CarregandoBloco rotulo="Carregando as publicações…" />
      ) : publicacoes.isError && !publicacoes.data ? (
        <EstadoErro erro={publicacoes.error} aoTentarNovamente={() => publicacoes.refetch()} tentando={publicacoes.isFetching} />
      ) : publicacoes.data.length === 0 ? (
        <EstadoVazio
          icone={Globe}
          titulo="Nenhuma publicação preparada"
          acao={
            podePreparar ? (
              <Button variant="secondary" onClick={() => setCriando(true)}>
                <FilePlus2 aria-hidden="true" />
                Preparar o primeiro rascunho
              </Button>
            ) : null
          }
        >
          <p>Prepare um rascunho a partir de um dossiê para revisar a projeção antes de publicá-la.</p>
        </EstadoVazio>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <nav aria-label="Publicações da organização" className="min-w-0">
            <ul className="divide-y rounded-md border bg-surface">
              {publicacoes.data.map((p) => {
                const ativa = p.id === selecionada?.id;
                return (
                  <li key={p.id}>
                    <Link
                      href={`${caminho}?publicacao=${encodeURIComponent(p.id)}`}
                      scroll={false}
                      aria-current={ativa ? "true" : undefined}
                      className={cn(
                        "block space-y-1.5 px-4 py-3 outline-offset-[-2px] hover:bg-surface-muted",
                        ativa && "bg-primary/5 shadow-[inset_3px_0_0_var(--primary)]",
                      )}
                    >
                      <span className="block text-sm font-semibold break-words">{p.titulo}</span>
                      <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <SeloSituacao descricao={descreverStatusPublicacao(p.status)} />
                        <span>
                          Criada em <time dateTime={p.criada_em}>{formatarInstante(p.criada_em)}</time>
                          {p.preparada_por ? ` por ${p.preparada_por}` : ""}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="min-w-0">
            {selecionada ? (
              <DetalhePublicacao
                key={selecionada.id}
                publicacao={selecionada}
                aoConcluir={(texto) => setAviso(texto)}
              />
            ) : (
              <EstadoVazio titulo={selecionadaId ? "Publicação não encontrada" : "Selecione uma publicação"}>
                <p>
                  {selecionadaId
                    ? "A publicação não existe ou pertence a outra organização."
                    : "Escolha uma publicação na lista para ver a prévia, a linha do tempo e as ações."}
                </p>
              </EstadoVazio>
            )}
          </div>
        </div>
      )}

      {criando ? (
        <DialogoNovoRascunho
          aoFechar={() => setCriando(false)}
          aoCriar={(p) => {
            setCriando(false);
            setAviso(`Rascunho “${p.titulo}” criado. Confira a prévia e envie à revisão.`);
            selecionar(p.id);
          }}
        />
      ) : null}
    </div>
  );
}

function DetalhePublicacao({ publicacao, aoConcluir }: { publicacao: Publicacao; aoConcluir: (texto: string) => void }) {
  const sessao = useSessaoAtiva();
  const podePreparar = podePrepararPublicacao(sessao);
  const podeAprovar = podeAprovarPublicacao(sessao);
  // regra dos quatro olhos: quem preparou não aprova nem rejeita (o servidor também recusa)
  const autoria = publicacao.preparada_por_id === sessao.usuario.id;
  const acao = useAcaoPublicacao();
  const [confirmando, setConfirmando] = useState<AcaoPublicacao | null>(null);
  const [nota, setNota] = useState("");
  const titulo = useRef<HTMLHeadingElement>(null);
  const status = descreverStatusPublicacao(publicacao.status);
  const marcos = linhaDoTempoPublicacao(publicacao);

  // ao escolher outra publicação, o foco vai para o detalhe (útil no celular, onde ele fica abaixo da lista)
  useEffect(() => {
    if (document.activeElement?.closest('nav[aria-label="Publicações da organização"]')) titulo.current?.focus();
  }, []);

  function abrir(qual: AcaoPublicacao) {
    acao.reset();
    setNota("");
    setConfirmando(qual);
  }

  function executar() {
    if (!confirmando) return;
    const qual = confirmando;
    acao.mutate(
      { id: publicacao.id, acao: qual, nota: nota.trim() || null },
      {
        onSuccess: () => {
          setConfirmando(null);
          aoConcluir(SUCESSO[qual]);
        },
      },
    );
  }

  const textos: Record<AcaoPublicacao, { titulo: string; confirmar: string; perigo: boolean; corpo: string }> = {
    enviar: {
      titulo: "Enviar à revisão",
      confirmar: "Enviar à revisão",
      perigo: false,
      corpo: "A projeção fica congelada e passa a aguardar a aprovação de outra pessoa com permissão de aprovar.",
    },
    aprovar: {
      titulo: "Aprovar e publicar",
      confirmar: "Aprovar e publicar",
      perigo: false,
      corpo: "A projeção da prévia ficará visível para qualquer pessoa no portal público da organização.",
    },
    rejeitar: {
      titulo: "Rejeitar a publicação",
      confirmar: "Rejeitar",
      perigo: true,
      corpo: "A publicação não será publicada. Para corrigir, será preciso preparar um novo rascunho.",
    },
    retirar: {
      titulo: "Retirar do portal",
      confirmar: "Retirar do portal",
      perigo: true,
      corpo: "O resumo deixa de aparecer no portal público. O registro e a linha do tempo são mantidos.",
    },
  };
  const texto = confirmando ? textos[confirmando] : null;

  return (
    <section aria-labelledby="publicacao-titulo" className="space-y-6 rounded-md border bg-surface p-4 sm:p-5">
      <div className="space-y-2">
        <h2 id="publicacao-titulo" ref={titulo} tabIndex={-1} className="scroll-mt-20 text-lg font-semibold leading-7 break-words focus:outline-none">
          {publicacao.titulo}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <SeloSituacao descricao={status} />
          <span className="text-sm text-muted-foreground">{status.descricao}</span>
        </div>
        <p className="text-sm leading-6 text-muted-foreground">
          Preparada por{" "}
          <span className="font-medium text-foreground">
            {autoria ? "você" : (publicacao.preparada_por ?? "pessoa não identificada")}
          </span>
          {publicacao.revisada_por ? (
            <>
              {" "}
              · Revisada por <span className="font-medium text-foreground">{publicacao.revisada_por}</span>
            </>
          ) : null}
        </p>
        {publicacao.nota_revisao ? (
          <p className="text-sm leading-6 break-words">
            <span className="font-medium">Nota da revisão:</span> {publicacao.nota_revisao}
          </p>
        ) : null}
        {publicacao.dossie_id ? (
          <Link
            href={`/dossies/${encodeURIComponent(publicacao.dossie_id)}`}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            <FolderOpen className="size-4" aria-hidden="true" />
            Dossiê de origem (privado)
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        {publicacao.status === "rascunho" && podePreparar ? (
          <Button onClick={() => abrir("enviar")}>
            <Send aria-hidden="true" />
            Enviar à revisão
          </Button>
        ) : null}
        {publicacao.status === "em_revisao" && podeAprovar ? (
          <>
            <Button
              onClick={() => abrir("aprovar")}
              disabled={autoria}
              aria-describedby={autoria ? "publicacao-quatro-olhos" : undefined}
            >
              <ShieldCheck aria-hidden="true" />
              Aprovar e publicar
            </Button>
            <Button
              variant="secondary"
              onClick={() => abrir("rejeitar")}
              disabled={autoria}
              aria-describedby={autoria ? "publicacao-quatro-olhos" : undefined}
            >
              <X aria-hidden="true" />
              Rejeitar
            </Button>
          </>
        ) : null}
        {publicacao.status === "publicada" && podeAprovar ? (
          <Button variant="secondary" onClick={() => abrir("retirar")}>
            <Undo2 aria-hidden="true" />
            Retirar do portal
          </Button>
        ) : null}
      </div>
      {publicacao.status === "em_revisao" && podeAprovar && autoria ? (
        <p id="publicacao-quatro-olhos" className="text-sm leading-6 text-muted-foreground">
          Você preparou esta publicação. Pela regra dos quatro olhos, a aprovação (ou a rejeição) precisa ser feita
          por outra pessoa com permissão de aprovar publicações.
        </p>
      ) : null}
      {publicacao.status === "em_revisao" && !podeAprovar ? (
        <p className="text-sm text-muted-foreground">Aguardando a aprovação de quem tem permissão de aprovar publicações.</p>
      ) : null}

      <section aria-labelledby="publicacao-linha" className="space-y-2">
        <h3 id="publicacao-linha" className="text-sm font-semibold">
          Linha do tempo
        </h3>
        <ol className="space-y-2">
          {marcos.map((marco) => (
            <li key={marco.rotulo} className="flex gap-2 text-sm leading-6">
              {marco.concluido ? (
                <CircleCheck className="mt-1 size-4 shrink-0 text-success" aria-hidden="true" />
              ) : (
                <CircleDashed className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span>
                <span className={marco.concluido ? "font-medium" : "text-muted-foreground"}>{marco.rotulo}</span>
                {marco.instante ? (
                  <>
                    {" "}
                    — <time dateTime={marco.instante}>{formatarInstante(marco.instante)}</time>
                  </>
                ) : (
                  <span className="text-muted-foreground"> — pendente</span>
                )}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="publicacao-previa" className="space-y-3">
        <div className="space-y-1">
          <h3 id="publicacao-previa" className="text-sm font-semibold">
            Prévia — exatamente como aparecerá no portal
          </h3>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            SHA-256 da projeção: <HashVerificavel hash={publicacao.sha256} descricao="da projeção" />
          </p>
        </div>
        <div className="space-y-4 rounded-md border border-dashed border-input p-4">
          <p className="text-base font-semibold break-words">{publicacao.titulo}</p>
          <ProjecaoPublicada projecao={publicacao.projecao} nivelTitulo={4} />
        </div>
      </section>

      {texto ? (
        <DialogoConfirmacao
          aberto
          aoFechar={() => setConfirmando(null)}
          titulo={texto.titulo}
          descricao={`“${publicacao.titulo}”`}
          rotuloConfirmar={texto.confirmar}
          rotuloCarregando="Enviando…"
          perigo={texto.perigo}
          focoNoCancelar={texto.perigo}
          carregando={acao.isPending}
          problema={acao.isError ? problemaPublicacao(acao.error, confirmando) : null}
          aoConfirmar={executar}
        >
          <p className="text-sm leading-6">{texto.corpo}</p>
          {confirmando === "aprovar" || confirmando === "rejeitar" ? (
            <Campo
              id="publicacao-nota"
              rotulo="Nota da revisão (opcional)"
              descricao="Até 1000 caracteres; fica registrada na publicação."
            >
              {(controle) => (
                <Textarea {...controle} rows={3} maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} />
              )}
            </Campo>
          ) : null}
        </DialogoConfirmacao>
      ) : null}
    </section>
  );
}

function DialogoNovoRascunho({ aoFechar, aoCriar }: { aoFechar: () => void; aoCriar: (p: Publicacao) => void }) {
  const dossies = useDossies();
  const criar = useCriarPublicacao();
  const [dossie, setDossie] = useState("");
  const [titulo, setTitulo] = useState("");
  const [erros, setErros] = useState<{ dossie?: string; titulo?: string }>({});

  return (
    <DialogoConfirmacao
      aberto
      aoFechar={aoFechar}
      titulo="Novo rascunho de publicação"
      descricao="O servidor monta a projeção do dossiê pela lista branca de campos publicáveis."
      rotuloConfirmar="Criar rascunho"
      rotuloCarregando="Criando…"
      carregando={criar.isPending}
      problema={criar.isError ? problemaDe(criar.error) : null}
      aoConfirmar={() => {
        const novos: typeof erros = {};
        if (!dossie) novos.dossie = "Escolha o dossiê de origem.";
        const t = titulo.trim();
        if (t.length < 3 || t.length > 200) novos.titulo = "O título deve ter de 3 a 200 caracteres.";
        setErros(novos);
        if (novos.dossie || novos.titulo) {
          document.getElementById(novos.dossie ? "rascunho-dossie" : "rascunho-titulo")?.focus();
          return;
        }
        criar.mutate({ dossie_id: dossie, titulo: t }, { onSuccess: aoCriar });
      }}
    >
      <Campo
        id="rascunho-dossie"
        rotulo="Dossiê de origem"
        erro={erros.dossie}
        descricao={dossies.isError ? "Não foi possível carregar os dossiês." : undefined}
      >
        {(controle) => (
          <Select
            {...controle}
            data-foco-inicial
            value={dossie}
            onChange={(e) => {
              const id = e.target.value;
              setDossie(id);
              const escolhido = dossies.data?.find((d) => d.id === id);
              if (escolhido && !titulo.trim()) setTitulo(escolhido.titulo.slice(0, 200));
              if (erros.dossie) setErros((a) => ({ ...a, dossie: undefined }));
            }}
          >
            <option value="">{dossies.isPending ? "Carregando dossiês…" : "Escolha o dossiê"}</option>
            {(dossies.data ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.titulo}
                {d.ano ? ` (${d.ano})` : ""}
              </option>
            ))}
          </Select>
        )}
      </Campo>
      <TextField
        id="rascunho-titulo"
        rotulo="Título público"
        descricao="3 a 200 caracteres. Aparece no portal; não inclua nomes de pessoas."
        maxLength={200}
        value={titulo}
        erro={erros.titulo}
        onChange={(e) => {
          setTitulo(e.target.value);
          if (erros.titulo) setErros((a) => ({ ...a, titulo: undefined }));
        }}
      />
    </DialogoConfirmacao>
  );
}
