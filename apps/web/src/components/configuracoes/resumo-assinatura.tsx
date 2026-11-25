import type { ReactNode } from "react";

import { Alert } from "@/components/ui/alert";
import type { Assinatura } from "@/lib/conta";
import { cn } from "@/lib/utils";
import {
  formatarData,
  formatarDecimal,
  formatarInstante,
  formatarInteiro,
  formatarMoeda,
  formatarUsd,
} from "@/lib/formatacao";
import {
  descreverSituacaoCobranca,
  descreverStatusOrganizacao,
  itensDeUso,
  type ItemUso,
} from "@/lib/regras-saas";

import { BarraUso } from "./barra-uso";
import { SeloSituacao } from "./rotulos";

function Dado({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{termo}</dt>
      <dd className="mt-1.5 break-words text-sm">{children}</dd>
    </div>
  );
}

function textoUso(item: ItemUso): string {
  switch (item.unidade) {
    case "mb":
      return `${formatarDecimal(item.uso)} MB de ${formatarInteiro(Number(item.limite))} MB`;
    case "usd":
      return `${formatarUsd(item.uso)} de ${formatarUsd(item.limite)}`;
    default:
      return `${formatarInteiro(Number(item.uso))} de ${formatarInteiro(Number(item.limite))}`;
  }
}

/** Encerramento: solicitado, executado (acesso bloqueado) e retenção até o expurgo — nada é apagado antes. */
export function SituacaoEncerramento({ assinatura }: { assinatura: Assinatura }) {
  if (assinatura.encerrada_em) {
    return (
      <Alert variant="aviso" titulo="Organização encerrada">
        Encerrada em {formatarInstante(assinatura.encerrada_em)} (horário de Brasília): acesso bloqueado. Os dados ficam
        retidos até {assinatura.expurgo_apos ? formatarData(assinatura.expurgo_apos) : "a data de expurgo definida pela plataforma"}.
      </Alert>
    );
  }
  if (assinatura.encerramento_solicitado_em) {
    return (
      <Alert variant="aviso" titulo="Encerramento solicitado">
        Solicitado em {formatarInstante(assinatura.encerramento_solicitado_em)} (horário de Brasília). Aguarda a
        execução pela administração da plataforma; até lá o acesso continua normal e nada é apagado.
      </Alert>
    );
  }
  return null;
}

/**
 * Plano, cobrança e uso vs. limites (GET .../assinatura). "Acima do limite" mostra os textos do
 * servidor; as barras seguem a mesma regra (uso > limite).
 */
export function ResumoAssinatura({
  assinatura,
  nivelTitulo = 2,
  compacto = false,
}: {
  assinatura: Assinatura;
  nivelTitulo?: 2 | 3;
  /** Dentro de gavetas estreitas: no máximo 2 colunas (a grade de 4 espreme os textos). */
  compacto?: boolean;
}) {
  const { plano } = assinatura;
  const Titulo = nivelTitulo === 2 ? "h2" : "h3";
  return (
    <div className="space-y-5">
      <dl className={cn("grid gap-px overflow-hidden rounded-xl border bg-border shadow-[var(--shadow-card)] sm:grid-cols-2", !compacto && "xl:grid-cols-4")}>
        <Dado termo="Plano">
          <span className="font-medium">{plano.nome}</span>{" "}
          <span className="text-muted-foreground">({plano.codigo})</span>
          {plano.ativo === false ? <span className="block text-xs text-muted-foreground">Plano inativo para novas adesões</span> : null}
        </Dado>
        <Dado termo="Preço mensal (BRL)">
          {plano.preco_mensal_brl ? formatarMoeda(plano.preco_mensal_brl) : "Definido em contrato (cobrança manual)"}
        </Dado>
        <Dado termo="Situação de cobrança">
          <SeloSituacao descricao={descreverSituacaoCobranca(assinatura.situacao_cobranca)} />
        </Dado>
        <Dado termo="Situação da organização">
          <SeloSituacao descricao={descreverStatusOrganizacao(assinatura.status_organizacao)} />
          <span className="mt-1 block text-xs text-muted-foreground">
            Plano desde <time dateTime={assinatura.desde}>{formatarInstante(assinatura.desde)}</time>
          </span>
        </Dado>
      </dl>
      {plano.descricao ? <p className="text-sm leading-6 text-muted-foreground">{plano.descricao}</p> : null}
      <SituacaoEncerramento assinatura={assinatura} />
      {assinatura.acima_do_limite.length > 0 ? (
        <Alert variant="aviso" titulo="Uso acima do limite do plano">
          <p>Novos registros desses tipos são recusados até o uso voltar ao limite ou o plano mudar:</p>
          <ul className="mt-1 list-disc pl-5">
            {assinatura.acima_do_limite.map((excesso) => (
              <li key={excesso}>{excesso}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      <section aria-label="Uso do plano" className="cartao-superficie space-y-4 p-5 sm:p-6">
        <Titulo className="text-sm font-semibold">Uso do plano</Titulo>
        <div className="grid gap-5 md:grid-cols-2">
          {itensDeUso(assinatura.uso, plano).map((item) => (
            <BarraUso
              key={item.chave}
              rotulo={item.rotulo}
              valor={textoUso(item)}
              percentual={item.percentual}
              acima={item.acima}
              nota={item.nota}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
