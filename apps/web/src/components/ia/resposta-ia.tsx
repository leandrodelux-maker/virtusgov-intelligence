"use client";

import { FolderOpen, Quote } from "lucide-react";
import Link from "next/link";
import { useId, type ReactNode } from "react";

import { Alert } from "@/components/ui/alert";
import { LinkExterno } from "@/components/ui/link-externo";
import { formatarInstante, formatarInteiro, formatarUsd } from "@/lib/formatacao";
import type { CitacaoIA, RespostaIA } from "@/lib/ia";
import { descreverOrigemCitacao, rotuloProvedor, urlSegura } from "@/lib/regras-ia";

import { SeloClassificacao, SeloModo, SeloVerificadoPeloSistema, StatusRevisao } from "./rotulos";

/** Explicação do modo extrativo (docs/integrations/ia-provedores.md e ia/assistente.py). */
export const EXPLICACAO_MODO_EXTRATIVO =
  "No modo extrativo o assistente não usa modelo de linguagem: devolve as verificações calculadas " +
  "pelo sistema e os trechos de documentos encontrados pela busca textual, sem redação nem " +
  "interpretação. Nada é enviado a provedor externo e não há custo. É o modo quando não há " +
  "provedor configurado no servidor e também o recurso quando o orçamento do mês acaba ou o " +
  "provedor falha.";

function Citacoes({ citacoes, rotulo }: { citacoes: CitacaoIA[]; rotulo: string }) {
  if (citacoes.length === 0) return null;
  return (
    <ul aria-label={rotulo} className="mt-2 space-y-2">
      {citacoes.map((citacao, indice) => {
        const url = urlSegura(citacao.url);
        return (
          <li
            key={`${citacao.referencia}-${indice}`}
            className="min-w-0 rounded-md border border-l-[3px] border-l-primary/60 bg-surface-muted/40 px-3 py-2"
          >
            <p className="text-xs leading-5 text-muted-foreground">
              <span className="font-semibold text-foreground">{citacao.referencia}</span> ·{" "}
              {descreverOrigemCitacao(citacao)}
            </p>
            <p className="text-sm font-medium leading-5 break-words">{citacao.titulo}</p>
            <blockquote className="mt-1 flex gap-2 text-sm leading-6">
              <Quote className="mt-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 whitespace-pre-line break-words">
                <span className="sr-only">Trecho citado: </span>
                {citacao.trecho}
              </span>
            </blockquote>
            {url ? (
              <LinkExterno href={url} className="mt-1 text-sm">
                Abrir a fonte ({citacao.referencia})
              </LinkExterno>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function Bloco({ titulo, descricao, children }: { titulo: string; descricao?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-2">
      <div className="space-y-0.5">
        <h4 id={id} className="text-sm font-semibold leading-6">
          {titulo}
        </h4>
        {descricao ? <p className="text-xs leading-5 text-muted-foreground">{descricao}</p> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * Resposta do assistente: aviso fixo do servidor, alertas de segurança, verificações calculadas
 * pelo sistema, afirmações com citações (documento/página/versão ou dado oficial, com trecho
 * literal), lacunas e uso/custo. Nada aqui afirma autorização de despesa: o texto exibido é o
 * do servidor, que bloqueia essa linguagem.
 */
export function RespostaAssistente({
  resposta,
  rotulos,
  nomeDossie,
}: {
  resposta: RespostaIA;
  /** Rótulos das classificações (GET /ia/politica). */
  rotulos: Record<string, string> | null | undefined;
  nomeDossie?: string | null;
}) {
  const idTitulo = useId();
  return (
    <article aria-labelledby={idTitulo} className="cartao-superficie min-w-0 space-y-6 p-5 sm:p-6">
      <header className="space-y-2.5 border-b pb-4">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-primary">Briefing analítico · Pergunta</p>
        <h3 id={idTitulo} className="font-display text-lg font-semibold leading-6 break-words">
          {resposta.pergunta}
        </h3>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <SeloModo modo={resposta.modo} provedor={resposta.uso?.provedor} />
          <StatusRevisao status={resposta.revisao_status} />
          <span>
            Respondida em <time dateTime={resposta.criado_em}>{formatarInstante(resposta.criado_em)}</time> (horário de
            Brasília)
          </span>
          {resposta.dossie_id ? (
            <Link
              href={`/dossies/${encodeURIComponent(resposta.dossie_id)}`}
              className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
            >
              <FolderOpen className="size-3.5" aria-hidden="true" />
              {nomeDossie ? `Dossiê: ${nomeDossie}` : "Dossiê consultado"}
            </Link>
          ) : null}
        </div>
      </header>

      <Alert variant="aviso" titulo="Revisão humana obrigatória">
        {resposta.aviso}
      </Alert>

      {resposta.alertas_seguranca.length > 0 ? (
        <Alert variant="erro" role="status" titulo="Alertas de segurança">
          <ul className="list-disc space-y-1 pl-4">
            {resposta.alertas_seguranca.map((alerta, i) => (
              <li key={i} className="break-words">
                {alerta}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <Bloco
        titulo="Verificações do sistema"
        descricao="Plano, elegibilidade e autorização conferidos pelo VirtusGov a partir do dossiê e dos dados oficiais — não pelo modelo. Autorização de despesa é sempre encaminhada à revisão jurídica/contábil."
      >
        {resposta.verificacoes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma verificação se aplica a esta pergunta.</p>
        ) : (
          <ul className="space-y-3">
            {resposta.verificacoes.map((v, i) => (
              <li key={`${v.item}-${i}`} className="min-w-0 rounded-md border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-sm font-semibold leading-6 break-words">{v.item}</p>
                  <div className="flex flex-wrap gap-2">
                    <SeloClassificacao codigo={v.situacao} rotulos={rotulos} />
                    <SeloVerificadoPeloSistema />
                  </div>
                </div>
                <p className="mt-1 text-sm leading-6 break-words">{v.detalhe}</p>
                <Citacoes citacoes={v.citacoes ?? []} rotulo={`Fontes da verificação: ${v.item}`} />
              </li>
            ))}
          </ul>
        )}
      </Bloco>

      <Bloco
        titulo="Afirmações com fontes"
        descricao="Cada afirmação cita uma fonte existente com trecho literal; as sem evidência são descartadas pelo servidor."
      >
        {resposta.afirmacoes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma afirmação com fonte verificável para esta pergunta.
          </p>
        ) : (
          <ol className="space-y-3">
            {resposta.afirmacoes.map((a, i) => (
              <li key={i} className="min-w-0 rounded-md border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 text-sm leading-6 break-words">{a.texto}</p>
                  <SeloClassificacao codigo={a.classificacao} rotulos={rotulos} />
                </div>
                <Citacoes citacoes={a.citacoes} rotulo={`Fontes da afirmação ${i + 1}`} />
              </li>
            ))}
          </ol>
        )}
      </Bloco>

      <Bloco titulo="Lacunas identificadas" descricao="O que as fontes disponíveis não permitem afirmar.">
        {resposta.lacunas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma lacuna registrada pelo assistente.</p>
        ) : (
          <ul className="list-disc space-y-1 pl-5 text-sm leading-6">
            {resposta.lacunas.map((lacuna, i) => (
              <li key={i} className="break-words">
                {lacuna}
              </li>
            ))}
          </ul>
        )}
      </Bloco>

      <Bloco titulo="Uso e custo">
        {resposta.uso ? (
          <dl className="grid gap-px overflow-hidden rounded-md border bg-border text-sm sm:grid-cols-2 xl:grid-cols-4">
            <Dado termo="Provedor e modelo">
              {rotuloProvedor(resposta.uso.provedor)} · <span className="break-all">{resposta.uso.modelo}</span>
            </Dado>
            <Dado termo="Tokens de entrada">{formatarInteiro(resposta.uso.tokens_entrada)}</Dado>
            <Dado termo="Tokens de saída">{formatarInteiro(resposta.uso.tokens_saida)}</Dado>
            <Dado termo="Custo (dólares americanos)">{formatarUsd(resposta.uso.custo_usd)}</Dado>
          </dl>
        ) : (
          <p className="text-sm leading-6 text-muted-foreground">
            Resposta em modo extrativo: nenhum dado foi enviado a provedor externo e não houve custo.
          </p>
        )}
      </Bloco>

      {resposta.revisao_status === "revisada" && resposta.revisao_nota ? (
        <Bloco titulo="Nota da revisão humana">
          <p className="whitespace-pre-line rounded-md border bg-surface-muted/40 px-3 py-2 text-sm leading-6 break-words">
            {resposta.revisao_nota}
          </p>
        </Bloco>
      ) : null}
    </article>
  );
}

function Dado({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-3 py-2">
      <dt className="text-xs text-muted-foreground">{termo}</dt>
      <dd className="mt-0.5 tabular-nums">{children}</dd>
    </div>
  );
}
