"use client";

import { CircleCheck, TriangleAlert } from "lucide-react";
import { useId, type ReactNode } from "react";

import { BaixarArquivo } from "@/components/dados/baixar-arquivo";
import { Secao } from "@/components/shell/cabecalho-pagina";
import {
  documentosComArquivo,
  STATUS_ELEGIBILIDADE,
  urlRelatorioCsv,
  type RelatorioDossie,
} from "@/lib/dossies";

import { StatusElegibilidade, StatusPlano } from "./rotulos";
import { ValoresSeparados } from "./valores-separados";

function Resumo({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {termo}
      </dt>
      <dd className="mt-1.5 text-sm">{children}</dd>
    </div>
  );
}

/**
 * Relatório do dossiê (o mesmo objeto de GET /dossies/{id}; CSV em /relatorio.csv): ressalvas
 * em destaque, valores separados e resumo. É subsídio técnico — não autoriza despesa.
 */
export function AbaRelatorio({
  relatorio,
  idRessalvas,
}: {
  relatorio: RelatorioDossie;
  idRessalvas: string;
}) {
  const idBase = useId();
  const { dossie, documentos, matriz, ressalvas, valores } = relatorio;
  const comArquivo = documentosComArquivo(documentos).length;

  return (
    <div className="space-y-8">
      <Secao
        id="relatorio-ressalvas-titulo"
        titulo="Ressalvas"
        descricao="Pontos que impedem ou condicionam conclusões sobre o recurso, calculados pelo servidor a partir dos registros do dossiê."
        acoes={
          <BaixarArquivo
            href={urlRelatorioCsv(dossie.id)}
            nome="relatorio-dossie.csv"
            aceitar="text/csv"
            rotulo="Baixar relatório (CSV)"
            tamanho="sm"
          />
        }
      >
        <div
          id={idRessalvas}
          tabIndex={-1}
          className="scroll-mt-20 overflow-hidden rounded-xl border border-l-[3px] border-l-warning bg-surface shadow-[var(--shadow-card)]"
        >
          <p className="flex items-center gap-2 border-b bg-warning/[0.05] px-4 py-3 font-display text-sm font-semibold">
            <TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden="true" />
            {ressalvas.length === 0
              ? "Nenhuma ressalva registrada"
              : `${ressalvas.length} ${ressalvas.length === 1 ? "ressalva" : "ressalvas"}`}
          </p>
          {ressalvas.length > 0 ? (
            <ul aria-label="Ressalvas do relatório" className="divide-y">
              {ressalvas.map((ressalva, indice) => (
                <li key={`${indice}-${ressalva}`} className="flex gap-3 px-4 py-3 text-sm leading-6">
                  <TriangleAlert className="mt-1 size-4 shrink-0 text-warning" aria-hidden="true" />
                  <span className="min-w-0 break-words text-pretty">{ressalva}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex gap-3 px-4 py-3 text-sm text-muted-foreground">
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
              O servidor não apontou ressalvas para este dossiê.
            </p>
          )}
        </div>
      </Secao>

      <Secao
        id="relatorio-valores-titulo"
        titulo="Valores (separados, nunca somados)"
        descricao="Cada bloco tem origem própria. Não há saldo calculado: saldo municipal depende de extrato bancário conciliado."
      >
        <ValoresSeparados idBase={`${idBase}-relatorio`} valores={valores} temEmenda={Boolean(dossie.emenda_id)} />
      </Secao>

      <Secao id="relatorio-resumo-titulo" titulo="Resumo do dossiê">
        <dl className="grid gap-px overflow-hidden rounded-xl border bg-border shadow-[var(--shadow-card)] sm:grid-cols-2 xl:grid-cols-3 sm:max-xl:[&>*:last-child:nth-child(odd)]:col-span-2">
          <Resumo termo="Plano de trabalho">
            <StatusPlano status={relatorio.plano_status} />
          </Resumo>
          <Resumo termo="Documentos">
            {documentos.length} {documentos.length === 1 ? "registrado" : "registrados"} ·{" "}
            {comArquivo} com arquivo enviado
          </Resumo>
          <Resumo termo="Revisões de elegibilidade">
            {matriz.length === 0 ? (
              <span className="text-muted-foreground">Nenhuma revisão registrada</span>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {STATUS_ELEGIBILIDADE.map((status) => {
                  const quantidade = matriz.filter((m) => m.status === status.valor).length;
                  if (quantidade === 0) return null;
                  return (
                    <li key={status.valor} className="inline-flex items-center gap-1.5">
                      <StatusElegibilidade status={status.valor} />
                      <span className="tabular-nums">{quantidade}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Resumo>
        </dl>
        <p className="text-xs leading-5 text-muted-foreground">
          Este relatório é subsídio técnico e não substitui parecer jurídico ou contábil. Nenhuma
          tela do VirtusGov autoriza despesas.
        </p>
      </Secao>
    </div>
  );
}
