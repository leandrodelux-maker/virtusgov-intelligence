"use client";

import { ClipboardCheck, Eye, History } from "lucide-react";
import { useState } from "react";

import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { podeRevisarIA, useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialogo } from "@/components/ui/dialogo";
import { DialogoConfirmacao } from "@/components/ui/dialogo-confirmacao";
import { Campo } from "@/components/ui/text-field";
import { Textarea } from "@/components/ui/textarea";
import { problemaDe } from "@/lib/api";
import { useDossies } from "@/lib/dossies";
import { formatarInstante } from "@/lib/formatacao";
import {
  LIMITE_HISTORICO_MAXIMO,
  LIMITE_HISTORICO_PADRAO,
  useHistoricoIA,
  useRevisarRespostaIA,
  type RespostaIA,
} from "@/lib/ia";
import { REVISAO_MAX, validarNotaRevisao } from "@/lib/regras-ia";

import { RespostaAssistente } from "./resposta-ia";
import { SeloModo, StatusRevisao } from "./rotulos";

/**
 * Histórico (GET /api/v1/ia/perguntas): as próprias perguntas; quem revisa (`ia.revisar`) ou
 * audita vê as da organização (RLS). "Registrar revisão" exige `ia.revisar` e uma nota.
 */
export function AbaHistorico({ rotulos }: { rotulos: Record<string, string> | undefined }) {
  const sessao = useSessaoAtiva();
  const podeRevisar = podeRevisarIA(sessao);
  const [limite, setLimite] = useState(LIMITE_HISTORICO_PADRAO);
  const historico = useHistoricoIA(limite);
  const dossies = useDossies();
  const [aberta, setAberta] = useState<RespostaIA | null>(null);
  const [revisando, setRevisando] = useState<RespostaIA | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const nomeDossie = (id: string | null | undefined) => dossies.data?.find((d) => d.id === id)?.titulo ?? null;

  if (historico.isPending) return <CarregandoBloco rotulo="Carregando o histórico de perguntas…" />;
  if (historico.isError && !historico.data) {
    return <EstadoErro erro={historico.error} aoTentarNovamente={() => historico.refetch()} tentando={historico.isFetching} />;
  }
  const itens = historico.data;

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">
        {podeRevisar
          ? "Você vê as perguntas de toda a organização (permissão de revisão) e pode registrar a revisão humana de cada resposta."
          : "Você vê as suas perguntas. Quem revisa ou audita vê as da organização."}{" "}
        Exibindo até {limite} perguntas, das mais recentes para as mais antigas.
      </p>
      {aviso ? (
        <Alert variant="sucesso" titulo="Revisão registrada">
          {aviso}
        </Alert>
      ) : null}
      {itens.length === 0 ? (
        <EstadoVazio icone={History} titulo="Nenhuma pergunta registrada">
          <p>As perguntas feitas ao assistente e as respostas ficam registradas aqui para auditoria e revisão.</p>
        </EstadoVazio>
      ) : (
        <ul aria-label="Perguntas registradas" className="space-y-3">
          {itens.map((r) => (
            <li key={r.id}>
              <article aria-label={r.pergunta} className="min-w-0 space-y-3 rounded-md border bg-surface p-4">
                <h3 className="text-sm font-semibold leading-6 break-words">{r.pergunta}</h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <SeloModo modo={r.modo} provedor={r.uso?.provedor} />
                  <StatusRevisao status={r.revisao_status} />
                  <time dateTime={r.criado_em}>{formatarInstante(r.criado_em)}</time>
                  {r.dossie_id ? <span>· {nomeDossie(r.dossie_id) ?? "com dossiê"}</span> : null}
                </div>
                {r.revisao_status === "revisada" && r.revisao_nota ? (
                  <p className="text-sm leading-6 break-words">
                    <span className="font-medium">Nota da revisão:</span> {r.revisao_nota}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setAberta(r)} aria-label={`Ver resposta: ${r.pergunta}`}>
                    <Eye aria-hidden="true" />
                    Ver resposta
                  </Button>
                  {podeRevisar && r.revisao_status === "pendente" ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setAviso(null);
                        setRevisando(r);
                      }}
                      aria-label={`Registrar revisão: ${r.pergunta}`}
                    >
                      <ClipboardCheck aria-hidden="true" />
                      Registrar revisão
                    </Button>
                  ) : null}
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
      {itens.length >= limite && limite < LIMITE_HISTORICO_MAXIMO ? (
        <Button variant="secondary" onClick={() => setLimite(LIMITE_HISTORICO_MAXIMO)} carregando={historico.isFetching}>
          Mostrar até {LIMITE_HISTORICO_MAXIMO} perguntas
        </Button>
      ) : null}

      <Dialogo
        aberto={aberta !== null}
        aoFechar={() => setAberta(null)}
        titulo="Resposta do assistente"
        descricao="Subsídio com fontes citadas; não autoriza despesas e exige revisão humana."
        posicao="direita"
      >
        {aberta ? (
          <div className="p-4 sm:p-5">
            <RespostaAssistente resposta={aberta} rotulos={rotulos} nomeDossie={nomeDossie(aberta.dossie_id)} />
          </div>
        ) : null}
      </Dialogo>

      <DialogoRevisao
        resposta={revisando}
        aoFechar={() => setRevisando(null)}
        aoConcluir={(r) => {
          setRevisando(null);
          setAviso(`A revisão da pergunta “${r.pergunta}” foi registrada com o seu usuário e a data.`);
        }}
      />
    </div>
  );
}

function DialogoRevisao({
  resposta,
  aoFechar,
  aoConcluir,
}: {
  resposta: RespostaIA | null;
  aoFechar: () => void;
  aoConcluir: (r: RespostaIA) => void;
}) {
  const revisar = useRevisarRespostaIA();
  const [nota, setNota] = useState("");
  const [erro, setErro] = useState<string | undefined>();

  function fechar() {
    setNota("");
    setErro(undefined);
    revisar.reset();
    aoFechar();
  }

  return (
    <DialogoConfirmacao
      aberto={resposta !== null}
      aoFechar={fechar}
      titulo="Registrar revisão humana"
      descricao={resposta ? `Pergunta: “${resposta.pergunta}”` : undefined}
      rotuloConfirmar="Registrar revisão"
      rotuloCarregando="Registrando…"
      carregando={revisar.isPending}
      problema={revisar.isError ? problemaDe(revisar.error) : null}
      aoConfirmar={() => {
        if (!resposta) return;
        const resultado = validarNotaRevisao(nota);
        if (!resultado.ok) {
          setErro(resultado.erro);
          document.getElementById("ia-nota-revisao")?.focus();
          return;
        }
        revisar.mutate(
          { id: resposta.id, nota: resultado.valor },
          {
            onSuccess: (r) => {
              setNota("");
              aoConcluir(r);
            },
          },
        );
      }}
    >
      <p className="text-sm leading-6 text-muted-foreground">
        A revisão registra quem conferiu a resposta e quando. Ela não transforma a resposta em parecer jurídico nem
        autoriza despesas.
      </p>
      <Campo
        id="ia-nota-revisao"
        rotulo="Nota da revisão (obrigatória)"
        erro={erro}
        descricao={`O que foi conferido nas fontes e a conclusão. ${nota.trim().length}/${REVISAO_MAX} caracteres.`}
      >
        {(controle) => (
          <Textarea
            {...controle}
            data-foco-inicial
            rows={4}
            maxLength={REVISAO_MAX}
            value={nota}
            onChange={(e) => {
              setNota(e.target.value);
              if (erro) setErro(undefined);
            }}
          />
        )}
      </Campo>
    </DialogoConfirmacao>
  );
}
