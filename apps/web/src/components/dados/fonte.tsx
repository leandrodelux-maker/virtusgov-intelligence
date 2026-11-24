import { Database } from "lucide-react";
import type { ReactNode } from "react";

import { LinkExterno } from "@/components/ui/link-externo";
import { formatarInstante, NAO_INFORMADO } from "@/lib/formatacao";
import { cn } from "@/lib/utils";

/**
 * Nota de origem exibida junto a cada bloco de dados: fonte, data de coleta/atualização
 * (horário de Brasília) e, quando houver, cobertura e documentação oficial.
 */
export interface NotaFonteProps {
  fonte: string | null | undefined;
  /** Instante UTC da coleta ou da última sincronização bem-sucedida. */
  atualizadoEm?: string | null;
  rotuloAtualizacao?: string;
  cobertura?: ReactNode;
  documentacao?: string | null;
  className?: string;
}

export function NotaFonte({
  fonte,
  atualizadoEm,
  rotuloAtualizacao = "Atualizado em",
  cobertura,
  documentacao,
  className,
}: NotaFonteProps) {
  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-5 text-muted-foreground",
        className,
      )}
    >
      <span className="inline-flex items-center gap-1.5">
        <Database className="size-3.5 shrink-0" aria-hidden="true" />
        <span>
          Fonte: <span className="text-foreground">{fonte ?? NAO_INFORMADO}</span>
        </span>
      </span>
      {atualizadoEm !== undefined ? (
        <span>
          {rotuloAtualizacao}:{" "}
          {atualizadoEm ? (
            <time dateTime={atualizadoEm} className="text-foreground">
              {formatarInstante(atualizadoEm)}
            </time>
          ) : (
            <span className="text-foreground">{NAO_INFORMADO}</span>
          )}
          {atualizadoEm ? " (horário de Brasília)" : null}
        </span>
      ) : null}
      {cobertura ? <span>Cobertura: {cobertura}</span> : null}
      {documentacao ? <LinkExterno href={documentacao}>Documentação oficial</LinkExterno> : null}
    </p>
  );
}
