"use client";

import { TriangleAlert } from "lucide-react";
import { useState, type FormEvent } from "react";

import { CarregandoBloco, EstadoErro } from "@/components/dados/estados";
import { useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogoConfirmacao } from "@/components/ui/dialogo-confirmacao";
import { FieldError } from "@/components/ui/field-error";
import { TextField } from "@/components/ui/text-field";
import { problemaDe } from "@/lib/api";
import { useAssinatura, useSolicitarEncerramento } from "@/lib/conta";
import { formatarData, formatarInstante } from "@/lib/formatacao";

import { SituacaoEncerramento } from "./resumo-assinatura";

/**
 * Zona de perigo: pedido de encerramento (POST /organizacao/encerramento) confirmado pelo
 * identificador (slug) digitado e por uma segunda confirmação. Nada é apagado: a plataforma
 * executa o encerramento (bloqueio de acesso) e os dados ficam retidos até a data de expurgo.
 */
export function AbaEncerramento({ aoIrExportacao }: { aoIrExportacao: () => void }) {
  const assinatura = useAssinatura();
  const solicitar = useSolicitarEncerramento();
  const [confirmacao, setConfirmacao] = useState("");
  const [ciente, setCiente] = useState(false);
  const [erros, setErros] = useState<{ confirmacao?: string; ciente?: string }>({});
  const [confirmando, setConfirmando] = useState(false);
  const sessao = useSessaoAtiva();
  const slug = sessao.organizacoes.find((o) => o.id === sessao.organizacao_ativa)?.slug ?? null;

  if (assinatura.isPending) return <CarregandoBloco rotulo="Carregando a situação da conta…" />;
  // sem a situação real (ex.: pedido já feito), o formulário não é oferecido
  if (assinatura.isError && !assinatura.data) {
    return (
      <EstadoErro
        erro={assinatura.error}
        aoTentarNovamente={() => assinatura.refetch()}
        tentando={assinatura.isFetching}
      />
    );
  }
  const jaSolicitado = Boolean(assinatura.data?.encerramento_solicitado_em || assinatura.data?.encerrada_em);

  function revisar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const novos: typeof erros = {};
    if (!confirmacao.trim()) novos.confirmacao = "Digite o identificador (slug) da organização.";
    if (!ciente) novos.ciente = "Confirme que entendeu o efeito do encerramento.";
    setErros(novos);
    if (novos.confirmacao) {
      document.getElementById("encerramento-slug")?.focus();
      return;
    }
    if (novos.ciente) {
      document.getElementById("encerramento-ciente")?.focus();
      return;
    }
    solicitar.reset();
    setConfirmando(true);
  }

  return (
    <section
      aria-labelledby="encerramento-titulo"
      className="space-y-5 rounded-md border border-danger/60 bg-surface p-4 sm:p-5"
    >
      <h2 id="encerramento-titulo" className="flex items-center gap-2 text-base font-semibold">
        <TriangleAlert className="size-5 text-danger" aria-hidden="true" />
        Zona de perigo: encerrar a conta da organização
      </h2>
      <ul className="list-disc space-y-1.5 pl-5 text-sm leading-6">
        <li>
          <strong>Nenhum dado é apagado</strong> ao solicitar ou ao executar o encerramento.
        </li>
        <li>A administração da plataforma confirma e executa o pedido; até lá, o acesso continua normal.</li>
        <li>Depois da execução, o acesso de todos os membros é bloqueado.</li>
        <li>
          Os dados ficam retidos até a data de expurgo — a maior retenção exigida pelos documentos ou o prazo mínimo
          da política da plataforma — e só depois podem ser expurgados.
        </li>
        <li>
          Exporte os dados antes.{" "}
          <Button variant="link" onClick={aoIrExportacao}>
            Ir para a exportação
          </Button>
        </li>
      </ul>

      {solicitar.isSuccess ? (
        <Alert variant="sucesso" titulo="Encerramento solicitado">
          <p>{solicitar.data.mensagem}</p>
          {solicitar.data.solicitado_em ? (
            <p>Solicitado em {formatarInstante(solicitar.data.solicitado_em)} (horário de Brasília).</p>
          ) : null}
          {solicitar.data.expurgo_apos ? <p>Expurgo não antes de {formatarData(solicitar.data.expurgo_apos)}.</p> : null}
        </Alert>
      ) : jaSolicitado && assinatura.data ? (
        <SituacaoEncerramento assinatura={assinatura.data} />
      ) : (
        <form noValidate onSubmit={revisar} className="space-y-4">
          <TextField
            id="encerramento-slug"
            rotulo="Identificador (slug) da organização"
            autoComplete="off"
            spellCheck={false}
            maxLength={80}
            value={confirmacao}
            erro={erros.confirmacao}
            descricao={
              slug
                ? `Digite exatamente: ${slug} (o mesmo do endereço do portal público, /portal/${slug}).`
                : "Digite exatamente como cadastrado — é o mesmo do endereço do portal público (/portal/identificador). Se não souber, peça à administração da plataforma."
            }
            onChange={(e) => {
              setConfirmacao(e.target.value);
              if (erros.confirmacao) setErros((a) => ({ ...a, confirmacao: undefined }));
            }}
          />
          <div className="space-y-1">
            <label className="flex items-start gap-3 text-sm leading-6">
              <input
                id="encerramento-ciente"
                type="checkbox"
                className="mt-1 size-4 shrink-0 accent-[var(--danger)]"
                checked={ciente}
                aria-invalid={erros.ciente ? true : undefined}
                aria-describedby={erros.ciente ? "encerramento-ciente-erro" : undefined}
                onChange={(e) => {
                  setCiente(e.target.checked);
                  if (erros.ciente) setErros((a) => ({ ...a, ciente: undefined }));
                }}
              />
              Entendo que, após a execução pela plataforma, o acesso da organização será bloqueado.
            </label>
            <FieldError id="encerramento-ciente-erro">{erros.ciente}</FieldError>
          </div>
          <Button type="submit" variant="perigo">
            Solicitar encerramento…
          </Button>
        </form>
      )}

      <DialogoConfirmacao
        aberto={confirmando}
        aoFechar={() => setConfirmando(false)}
        titulo="Confirmar o pedido de encerramento"
        descricao="A administração da plataforma será avisada para executar o encerramento."
        rotuloConfirmar="Confirmar o pedido"
        rotuloCarregando="Enviando o pedido…"
        perigo
        carregando={solicitar.isPending}
        problema={solicitar.isError ? problemaDe(solicitar.error) : null}
        aoConfirmar={() =>
          solicitar.mutate(confirmacao.trim(), {
            onSuccess: () => {
              setConfirmando(false);
              setConfirmacao("");
              setCiente(false);
            },
          })
        }
      >
        <p className="text-sm leading-6">
          Identificador digitado: <code className="break-all">{confirmacao.trim()}</code>. Se não corresponder ao da
          organização, o pedido é recusado e nada muda.
        </p>
      </DialogoConfirmacao>
    </section>
  );
}
