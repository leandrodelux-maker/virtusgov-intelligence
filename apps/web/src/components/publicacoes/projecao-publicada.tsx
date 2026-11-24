import { Info } from "lucide-react";
import type { ReactNode } from "react";

import { ValorMonetario } from "@/components/dados/valor";
import { StatusElegibilidade, StatusPlano } from "@/components/dossies/rotulos";
import { NAO_INFORMADO } from "@/lib/formatacao";
import { lerProjecao } from "@/lib/regras-saas";

function Dado({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{termo}</dt>
      <dd className="mt-1.5 break-words text-sm">{children}</dd>
    </div>
  );
}

/**
 * Resumo publicado de um dossiê (projeção congelada pelo servidor). Usado TANTO na prévia
 * interna quanto no portal público: o que a equipe revisa é exatamente o que o portal mostra.
 * Só campos da lista branca; documentos, arquivos, lançamentos e nomes nunca chegam aqui.
 */
export function ProjecaoPublicada({ projecao, nivelTitulo = 3 }: { projecao: unknown; nivelTitulo?: 2 | 3 | 4 }) {
  const p = lerProjecao(projecao);
  const Titulo = (["h2", "h3", "h4"] as const)[nivelTitulo - 2] ?? "h3";
  return (
    <div className="min-w-0 space-y-5">
      <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2">
        <Dado termo="Exercício">{p.exercicio ?? <span className="text-muted-foreground">{NAO_INFORMADO}</span>}</Dado>
        <Dado termo="Emenda parlamentar">
          {p.emenda ? (
            <>
              Código {p.emenda.codigo}
              {p.emenda.ano ? ` (${p.emenda.ano})` : ""}
            </>
          ) : (
            <span className="text-muted-foreground">Sem emenda vinculada</span>
          )}
        </Dado>
        <Dado termo="Plano de trabalho">
          {p.planoStatus ? <StatusPlano status={p.planoStatus} /> : <span className="text-muted-foreground">{NAO_INFORMADO}</span>}
        </Dado>
        <Dado termo="Pagamento federal (BRL)">
          <ValorMonetario valor={p.pagamentoFederalBrl} />
        </Dado>
      </dl>
      {p.observacao ? (
        <p className="flex gap-2 rounded-md border border-l-[3px] border-l-primary bg-surface px-4 py-3 text-sm leading-6">
          <Info className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{p.observacao}</span>
        </p>
      ) : null}

      <section className="space-y-2">
        <Titulo className="text-sm font-semibold">Elegibilidade das despesas</Titulo>
        {p.elegibilidade.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma despesa analisada na matriz de elegibilidade.</p>
        ) : (
          <ul className="divide-y rounded-md border bg-surface">
            {p.elegibilidade.map((linha, i) => (
              <li key={`${linha.despesa}-${i}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <span className="min-w-0 text-sm break-words">{linha.despesa}</span>
                <StatusElegibilidade status={linha.situacao} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <Titulo className="text-sm font-semibold">Ressalvas</Titulo>
        {p.ressalvas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma ressalva registrada.</p>
        ) : (
          <ul className="list-disc space-y-1 pl-5 text-sm leading-6">
            {p.ressalvas.map((r, i) => (
              <li key={i} className="break-words">
                {r}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <Titulo className="text-sm font-semibold">Fontes</Titulo>
        {p.fontes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sem fonte oficial vinculada (dossiê sem emenda).</p>
        ) : (
          <ul className="list-disc space-y-1 pl-5 text-sm leading-6">
            {p.fontes.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
