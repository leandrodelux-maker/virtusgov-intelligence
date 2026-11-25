import { Building2, Landmark, Scale } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ValorMonetario } from "@/components/dados/valor";
import { Alert } from "@/components/ui/alert";
import type { ValoresDossie } from "@/lib/dossies";
import { cn } from "@/lib/utils";

function Grupo({
  id,
  icone: Icone,
  titulo,
  descricao,
  bordaTopo,
  corIcone,
  children,
}: {
  id: string;
  icone: LucideIcon;
  titulo: string;
  descricao: string;
  bordaTopo: string;
  corIcone: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "relative overflow-hidden rounded-xl border bg-surface shadow-[var(--shadow-card)] before:absolute before:inset-x-0 before:top-0 before:h-[2.5px]",
        bordaTopo,
      )}
    >
      <div className="border-b bg-surface-subtle/70 px-4 py-3.5">
        <h3 id={id} className="flex items-center gap-2.5 font-display text-sm font-semibold">
          <span
            aria-hidden="true"
            className={cn(
              "inline-flex size-7 shrink-0 items-center justify-center rounded-lg",
              corIcone,
            )}
          >
            <Icone className="size-3.5" />
          </span>
          {titulo}
        </h3>
        <p className="mt-1.5 text-xs leading-5 text-muted-foreground">{descricao}</p>
      </div>
      <dl className="divide-y divide-border/70">{children}</dl>
    </section>
  );
}

function Valor({ termo, valor, nota }: { termo: string; valor: string | null; nota?: string }) {
  return (
    <div className="px-4 py-3.5">
      <dt className="text-[0.6875rem] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
        {termo}
      </dt>
      <dd className="mt-1.5 font-display text-xl font-bold tabular-nums tracking-[-0.02em]">
        <ValorMonetario valor={valor} />
      </dd>
      {nota ? <dd className="mt-1 text-xs leading-5 text-muted-foreground">{nota}</dd> : null}
    </div>
  );
}

/**
 * Pagamento federal (CGU), créditos conciliados e lançamentos locais em blocos SEPARADOS: são
 * grandezas independentes — nunca somadas entre si e nunca usadas para inferir saldo.
 */
export function ValoresSeparados({
  idBase,
  valores,
  temEmenda,
}: {
  idBase: string;
  valores: ValoresDossie;
  temEmenda: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Grupo
          id={`${idBase}-federal`}
          icone={Landmark}
          titulo="Dado federal"
          descricao="Pagamentos dos documentos da emenda vinculada ao favorecido do dossiê, segundo a CGU."
          bordaTopo="before:bg-primary"
          corIcone="bg-primary/10 text-primary"
        >
          <Valor
            termo="Pagamento federal (CGU)"
            valor={valores.pagamento_federal}
            nota={
              valores.pagamento_federal
                ? undefined
                : temEmenda
                  ? "Nenhum pagamento da emenda para o favorecido na base consolidada."
                  : "Dossiê sem emenda vinculada."
            }
          />
        </Grupo>
        <Grupo
          id={`${idBase}-conciliacao`}
          icone={Scale}
          titulo="Conciliação manual"
          descricao="Créditos locais marcados como conciliados por uma pessoa revisora."
          bordaTopo="before:bg-success"
          corIcone="bg-success/10 text-success"
        >
          <Valor
            termo="Créditos conciliados"
            valor={valores.creditos_conciliados}
            nota={valores.creditos_conciliados ? undefined : "Nenhum crédito conciliado."}
          />
        </Grupo>
        <Grupo
          id={`${idBase}-locais`}
          icone={Building2}
          titulo="Lançamentos locais"
          descricao="Registrados pela organização no dossiê; não comprovam, sozinhos, crédito em conta."
          bordaTopo="before:bg-border-strong"
          corIcone="bg-surface-muted text-muted-foreground"
        >
          <Valor
            termo="Créditos registrados"
            valor={valores.creditos_registrados}
            nota={valores.creditos_registrados ? undefined : "Nenhum crédito lançado."}
          />
          <Valor
            termo="Débitos registrados"
            valor={valores.debitos_registrados}
            nota={valores.debitos_registrados ? undefined : "Nenhum débito lançado."}
          />
        </Grupo>
      </div>
      <Alert variant="info" titulo="Nenhum saldo é calculado">
        {valores.observacao}
      </Alert>
    </div>
  );
}
