import { Building2, Landmark, Scale } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { ValorMonetario } from "@/components/dados/valor";
import { Alert } from "@/components/ui/alert";
import type { ValoresDossie } from "@/lib/dossies";

function Grupo({
  id,
  icone: Icone,
  titulo,
  descricao,
  children,
}: {
  id: string;
  icone: LucideIcon;
  titulo: string;
  descricao: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="rounded-md border bg-surface">
      <div className="border-b px-4 py-3">
        <h3 id={id} className="flex items-center gap-2 text-sm font-semibold">
          <Icone className="size-4 text-muted-foreground" aria-hidden="true" />
          {titulo}
        </h3>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{descricao}</p>
      </div>
      <dl className="divide-y">{children}</dl>
    </section>
  );
}

function Valor({ termo, valor, nota }: { termo: string; valor: string | null; nota?: string }) {
  return (
    <div className="px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {termo}
      </dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums">
        <ValorMonetario valor={valor} />
      </dd>
      {nota ? <dd className="mt-0.5 text-xs leading-5 text-muted-foreground">{nota}</dd> : null}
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
    <div className="space-y-3">
      <div className="grid gap-4 lg:grid-cols-3">
        <Grupo
          id={`${idBase}-federal`}
          icone={Landmark}
          titulo="Dado federal"
          descricao="Pagamentos dos documentos da emenda vinculada ao favorecido do dossiê, segundo a CGU."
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
