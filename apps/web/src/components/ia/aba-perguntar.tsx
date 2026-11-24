"use client";

import { Bot, Send, Settings } from "lucide-react";
import { useState, type FormEvent } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { Secao } from "@/components/shell/cabecalho-pagina";
import { podeConfigurarIA, podeUsarIA, useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Campo } from "@/components/ui/text-field";
import { Textarea } from "@/components/ui/textarea";
import { descreverEspera, problemaDe } from "@/lib/api";
import { useDossies } from "@/lib/dossies";
import { usePerguntarIA, type ConfiguracaoIA } from "@/lib/ia";
import { PERGUNTA_MAX, rotuloProvedor, situacaoPolitica, validarPergunta } from "@/lib/regras-ia";

import { EXPLICACAO_MODO_EXTRATIVO, RespostaAssistente } from "./resposta-ia";
import { SeloModo } from "./rotulos";

/** Como o assistente responde nesta instalação (modo, provedor e garantias). */
export function ModoDeResposta({ config }: { config: ConfiguracaoIA }) {
  return (
    <div className="space-y-2 rounded-md border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold">Como o assistente responde aqui</p>
        <SeloModo modo={config.modo} provedor={config.provedor} />
      </div>
      {config.modo === "extrativo" ? (
        <p className="text-sm leading-6 text-muted-foreground">{EXPLICACAO_MODO_EXTRATIVO}</p>
      ) : (
        <p className="text-sm leading-6 text-muted-foreground">
          Provedor configurado no servidor: {rotuloProvedor(config.provedor)}
          {config.modelo ? <> (modelo <span className="break-all">{config.modelo}</span>)</> : null}. Só os trechos
          recuperados dos documentos são enviados, com CPF, e-mail e telefone mascarados; o custo de cada resposta
          é registrado em dólares. Sem orçamento no mês ou com falha do provedor, a resposta volta a ser extrativa.
        </p>
      )}
    </div>
  );
}

/**
 * Pergunta ao assistente (POST /api/v1/ia/perguntas) com dossiê opcional. Estados: IA
 * desabilitada (orientação ao administrador), política desatualizada, papel sem `ia.usar`,
 * limite de perguntas (429) e a resposta com fontes.
 */
export function AbaPerguntar({
  config,
  carregando,
  erro,
  aoTentarNovamente,
  tentando,
  rotulos,
  dossieInicial,
  aoAbrirConfiguracao,
}: {
  config: ConfiguracaoIA | undefined;
  carregando: boolean;
  erro: unknown;
  aoTentarNovamente: () => void;
  tentando: boolean;
  rotulos: Record<string, string> | undefined;
  dossieInicial: string | null;
  aoAbrirConfiguracao: () => void;
}) {
  const sessao = useSessaoAtiva();
  const podeUsar = podeUsarIA(sessao);
  const podeConfigurar = podeConfigurarIA(sessao);

  if (carregando) return <CarregandoBloco rotulo="Carregando a situação do assistente…" />;
  if (!config) return <EstadoErro erro={erro} aoTentarNovamente={aoTentarNovamente} tentando={tentando} />;

  if (!config.habilitada) {
    return (
      <EstadoVazio
        icone={Bot}
        titulo="Assistente IA desabilitado nesta organização"
        acao={
          podeConfigurar ? (
            <Button variant="secondary" onClick={aoAbrirConfiguracao}>
              <Settings aria-hidden="true" />
              Abrir política e configuração
            </Button>
          ) : null
        }
      >
        <p>
          Para usar o assistente, um administrador da organização precisa ler e aceitar a política de uso e definir
          o orçamento mensal (em dólares americanos).
        </p>
        {podeConfigurar ? null : <p>Fale com o administrador da sua organização.</p>}
      </EstadoVazio>
    );
  }

  const politica = situacaoPolitica(config);
  return (
    <div className="space-y-6">
      {politica !== "vigente" ? (
        <Alert variant="aviso" titulo="Política de uso atualizada">
          A política vigente é a versão {config.politica_atual}
          {config.politica_versao ? `; a organização aceitou a versão ${config.politica_versao}` : ""}. Novas
          perguntas ficam bloqueadas até o administrador aceitar a versão vigente.
          {podeConfigurar ? (
            <Button variant="link" className="ml-1" onClick={aoAbrirConfiguracao}>
              Revisar a política
            </Button>
          ) : null}
        </Alert>
      ) : null}
      <ModoDeResposta config={config} />
      {podeUsar ? (
        <FormularioPergunta rotulos={rotulos} dossieInicial={dossieInicial} />
      ) : (
        <Alert variant="info" titulo="Somente consulta">
          Seu papel permite consultar o histórico, mas não fazer perguntas ao assistente.
        </Alert>
      )}
    </div>
  );
}

function FormularioPergunta({
  rotulos,
  dossieInicial,
}: {
  rotulos: Record<string, string> | undefined;
  dossieInicial: string | null;
}) {
  const dossies = useDossies();
  const perguntar = usePerguntarIA();
  const [texto, setTexto] = useState("");
  const [dossie, setDossie] = useState(dossieInicial ?? "");
  const [erro, setErro] = useState<string | undefined>();
  const problema = perguntar.isError ? problemaDe(perguntar.error) : null;
  const listaDossies = dossies.data ?? [];
  const dossieValido = dossie && listaDossies.some((d) => d.id === dossie) ? dossie : "";
  const nomeDossie = (id: string | null | undefined) => listaDossies.find((d) => d.id === id)?.titulo ?? null;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarPergunta(texto);
    if (!resultado.ok) {
      setErro(resultado.erro);
      document.getElementById("ia-pergunta")?.focus();
      return;
    }
    setErro(undefined);
    perguntar.mutate({ pergunta: resultado.valor, dossieId: dossieValido || null });
  }

  return (
    <div className="space-y-6">
      <form noValidate onSubmit={enviar} className="space-y-4 rounded-md border bg-surface p-4 sm:p-5">
        <Campo
          id="ia-dossie"
          rotulo="Dossiê (opcional)"
          descricao={
            dossies.isError
              ? "Não foi possível carregar os dossiês; a pergunta pode ser feita sem dossiê."
              : "Com um dossiê, o sistema confere plano, elegibilidade e autorização dele e prioriza os documentos dele."
          }
        >
          {(controle) => (
            <Select
              {...controle}
              value={dossieValido}
              disabled={perguntar.isPending}
              onChange={(e) => setDossie(e.target.value)}
            >
              <option value="">Sem dossiê — documentos da organização e dados oficiais</option>
              {listaDossies.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.titulo}
                  {d.ano ? ` (${d.ano})` : ""}
                </option>
              ))}
            </Select>
          )}
        </Campo>
        <Campo
          id="ia-pergunta"
          rotulo="Sua pergunta"
          erro={erro}
          descricao={`${texto.trim().length}/${PERGUNTA_MAX} caracteres. Ex.: “O plano de trabalho do dossiê está aprovado? Quais documentos comprovam?”`}
        >
          {(controle) => (
            <Textarea
              {...controle}
              rows={4}
              maxLength={PERGUNTA_MAX}
              value={texto}
              disabled={perguntar.isPending}
              onChange={(e) => {
                setTexto(e.target.value);
                if (erro) setErro(undefined);
              }}
            />
          )}
        </Campo>
        {problema?.status === 429 ? (
          <Alert variant="aviso" role="alert" titulo="Limite de perguntas atingido">
            Cada pessoa pode fazer até 30 perguntas por hora ao assistente.{" "}
            {problema.aguardarSegundos
              ? `Aguarde ${descreverEspera(problema.aguardarSegundos)} e tente novamente.`
              : "Aguarde e tente novamente."}
          </Alert>
        ) : (
          <AlertaProblema problema={problema} />
        )}
        <Button type="submit" carregando={perguntar.isPending}>
          {perguntar.isPending ? null : <Send aria-hidden="true" />}
          {perguntar.isPending ? "Consultando as fontes…" : "Perguntar ao assistente"}
        </Button>
      </form>

      {perguntar.isSuccess ? (
        <Secao id="ia-resposta" titulo="Resposta">
          <RespostaAssistente
            resposta={perguntar.data}
            rotulos={rotulos}
            nomeDossie={nomeDossie(perguntar.data.dossie_id)}
          />
        </Secao>
      ) : null}
    </div>
  );
}
