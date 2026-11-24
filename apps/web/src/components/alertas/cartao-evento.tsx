import Link from "next/link";
import type { ReactNode } from "react";

import { HashVerificavel } from "@/components/dados/hash";
import { Badge } from "@/components/ui/badge";
import { LinkExterno } from "@/components/ui/link-externo";
import type { EventoAlerta } from "@/lib/alertas";
import { CAMPOS_MONETARIOS_DETALHES, ROTULOS_DETALHES, rotuloMudanca } from "@/lib/assinaturas-alertas";
import { formatarData, formatarInstante, formatarMoeda, NAO_INFORMADO, temValor } from "@/lib/formatacao";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const INSTANTE = /^\d{4}-\d{2}-\d{2}T/;

/** Valor de `detalhes` (conteúdo da fonte, só exibido como texto — nunca interpretado). */
function valorDetalhe(chave: string, valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === "boolean") return valor ? "Sim" : "Não";
  if (typeof valor === "number") return String(valor);
  if (typeof valor !== "string") return null;
  if (CAMPOS_MONETARIOS_DETALHES.has(chave) && temValor(valor)) return formatarMoeda(valor);
  if (DATA.test(valor)) return formatarData(valor);
  if (INSTANTE.test(valor)) return formatarInstante(valor);
  return valor;
}

function Meta({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{termo}</dt>
      <dd className="break-words text-sm">{children}</dd>
    </div>
  );
}

/**
 * Evento verificável: o que mudou, quando foi detectado, a fonte, o link oficial (quando a fonte
 * informa) e a verificação — registro bruto versionado, versão e SHA-256 do payload original.
 */
export function CartaoEvento({ evento, rotuloTipo }: { evento: EventoAlerta; rotuloTipo: string }) {
  const idTitulo = `evento-${evento.id}`;
  const detalhes = Object.entries(evento.detalhes)
    .map(([chave, valor]) => [chave, valorDetalhe(chave, valor)] as const)
    .filter((par): par is readonly [string, string] => par[1] !== null);

  return (
    <article aria-labelledby={idTitulo} className="space-y-3 rounded-md border bg-surface p-4">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">{rotuloTipo}</Badge>
          <Badge variant={evento.mudanca === "prazo" ? "aviso" : "neutro"}>{rotuloMudanca(evento.mudanca)}</Badge>
        </div>
        <h3 id={idTitulo} className="text-sm font-semibold leading-6 break-words">
          {evento.titulo}
        </h3>
      </header>
      <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2 xl:grid-cols-5">
        <Meta termo="Município">
          {evento.municipio_ibge ? (
            <Link
              href={`/municipios/${evento.municipio_ibge}`}
              className="tabular-nums text-primary underline-offset-4 hover:underline"
            >
              IBGE {evento.municipio_ibge}
            </Link>
          ) : (
            <span className="text-muted-foreground">{NAO_INFORMADO}</span>
          )}
        </Meta>
        <Meta termo="Sujeito">
          {evento.sujeito ? (
            <span className="break-all">{evento.sujeito}</span>
          ) : (
            <span className="text-muted-foreground">{NAO_INFORMADO}</span>
          )}
        </Meta>
        <Meta termo="Data de referência (fato oficial)">{formatarData(evento.data_referencia)}</Meta>
        <Meta termo="Detectado em">
          <time dateTime={evento.detectado_em}>{formatarInstante(evento.detectado_em)}</time>
        </Meta>
        <Meta termo="Fonte">{evento.fonte_nome}</Meta>
      </dl>
      {detalhes.length > 0 ? (
        <details className="group rounded-md border bg-surface-muted/40 px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium">Detalhes informados pela fonte</summary>
          <dl className="mt-2 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {detalhes.map(([chave, valor]) => (
              <div key={chave} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{ROTULOS_DETALHES[chave] ?? chave}</dt>
                <dd className="break-words">{valor}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
      <div className="flex flex-col gap-2 border-t pt-3 text-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
          <span className="font-semibold text-foreground">Verificação:</span>
          <span>
            registro <code className="break-all font-mono">{evento.verificacao.registro_id}</code>
          </span>
          <span>· versão {evento.verificacao.versao}</span>
          <span className="inline-flex items-center gap-1">
            · SHA-256
            <HashVerificavel hash={evento.verificacao.sha256} descricao={`do evento “${evento.titulo}”`} />
          </span>
        </p>
        {evento.link_oficial && /^https:\/\//.test(evento.link_oficial) ? (
          <LinkExterno href={evento.link_oficial}>Ver na fonte oficial</LinkExterno>
        ) : (
          <span className="text-muted-foreground">Sem link oficial informado pela fonte.</span>
        )}
      </div>
    </article>
  );
}
