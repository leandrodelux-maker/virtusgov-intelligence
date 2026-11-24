import { FileText } from "lucide-react";
import type { ReactNode } from "react";

import { EstadoVazio } from "@/components/dados/estados";
import { ValorMonetario } from "@/components/dados/valor";
import { Badge } from "@/components/ui/badge";
import { LinkExterno } from "@/components/ui/link-externo";
import type { DocumentoFinanceiro } from "@/lib/consultas";
import {
  formatarCnpj,
  formatarData,
  formatarInstante,
  NAO_INFORMADO,
  rotuloFase,
} from "@/lib/formatacao";

function Campo({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{termo}</dt>
      <dd className="break-words text-sm">{children}</dd>
    </div>
  );
}

function ouNaoInformado(valor: string | null | undefined): ReactNode {
  return valor ? valor : <span className="text-muted-foreground">{NAO_INFORMADO}</span>;
}

/** Documentos financeiros da emenda em ordem de data (empenhos, liquidações e pagamentos). */
export function LinhaDoTempo({ documentos }: { documentos: DocumentoFinanceiro[] }) {
  if (documentos.length === 0) {
    return (
      <EstadoVazio icone={FileText} titulo="Nenhum documento vinculado na base">
        <p>Os documentos aparecem aqui quando são sincronizados a partir da CGU.</p>
      </EstadoVazio>
    );
  }

  return (
    <ol className="relative space-y-4 border-l border-border pl-5 sm:pl-6">
      {documentos.map((doc) => (
        <li key={`${doc.codigo}-${doc.fase}`} className="relative">
          <span
            aria-hidden="true"
            className="absolute -left-[1.6rem] top-4 size-2.5 rounded-full border-2 border-surface bg-primary ring-1 ring-primary sm:-left-[1.85rem]"
          />
          <article className="rounded-md border bg-surface px-4 py-3 sm:px-5">
            <header className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="info">{rotuloFase(doc.fase)}</Badge>
                <h3 className="text-sm font-semibold">
                  {doc.data ? <time dateTime={doc.data}>{formatarData(doc.data)}</time> : "Data não informada"}
                </h3>
              </div>
              <p className="text-base font-semibold">
                <span className="sr-only">Valor: </span>
                <ValorMonetario valor={doc.valor} />
              </p>
            </header>

            <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
              <Campo termo="Favorecido">
                {doc.favorecido_nome || doc.favorecido_codigo ? (
                  <>
                    {doc.favorecido_nome ?? NAO_INFORMADO}
                    {doc.favorecido_codigo ? (
                      <span className="block text-xs text-muted-foreground">
                        {formatarCnpj(doc.favorecido_codigo)}
                      </span>
                    ) : null}
                  </>
                ) : (
                  ouNaoInformado(null)
                )}
              </Campo>
              <Campo termo="Ação orçamentária">{ouNaoInformado(doc.acao)}</Campo>
              <Campo termo="Processo">{ouNaoInformado(doc.processo)}</Campo>
              <Campo termo="Órgão">{ouNaoInformado(doc.orgao)}</Campo>
              <Campo termo="Unidade gestora">{ouNaoInformado(doc.unidade_gestora)}</Campo>
              <Campo termo="Documento">
                <span className="break-all">{doc.codigo}</span>
                {doc.codigo_resumido ? (
                  <span className="block text-xs text-muted-foreground">{doc.codigo_resumido}</span>
                ) : null}
              </Campo>
            </dl>

            <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground">
              <span>
                Fonte: {doc.proveniencia.fonte ?? NAO_INFORMADO}
                {doc.proveniencia.coletado_em
                  ? ` · coletado em ${formatarInstante(doc.proveniencia.coletado_em)}`
                  : ""}
                {doc.detalhe_disponivel ? "" : " · detalhe do documento ainda não coletado"}
              </span>
              {doc.link_oficial ? (
                <LinkExterno href={doc.link_oficial} className="text-xs">
                  Ver no Portal da Transparência
                </LinkExterno>
              ) : null}
            </footer>
          </article>
        </li>
      ))}
    </ol>
  );
}
