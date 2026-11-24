"use client";

import { DatabaseZap, Save } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { CarregandoBloco, EstadoErro } from "@/components/dados/estados";
import { BarraUso } from "@/components/configuracoes/barra-uso";
import { Secao } from "@/components/shell/cabecalho-pagina";
import { podeConfigurarIA, podeIndexarDocumentos, useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Campo } from "@/components/ui/text-field";
import { problemaDe } from "@/lib/api";
import { useAssinatura } from "@/lib/conta";
import { formatarInstante, formatarInteiro, formatarUsd } from "@/lib/formatacao";
import {
  useIndexarDocumentos,
  useSalvarConfiguracaoIA,
  type ConfiguracaoIA,
  type PoliticaIA,
} from "@/lib/ia";
import { decimalParaCampo, rotuloProvedor, situacaoPolitica, validarConfiguracaoIA } from "@/lib/regras-ia";
import { percentualDecimal } from "@/lib/valores";

import { SeloClassificacao, SeloModo } from "./rotulos";

function Dado({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{termo}</dt>
      <dd className="mt-1.5 break-words text-sm">{children}</dd>
    </div>
  );
}

/**
 * Política institucional (texto e classificações vindos da API), situação, orçamento e gasto do
 * mês em USD e indexação de documentos. Alterar exige `ia.configurar`; indexar, `buscas.gerenciar`.
 */
export function AbaConfiguracaoIA({
  config,
  politica,
  carregando,
  erro,
  aoTentarNovamente,
  tentando,
}: {
  config: ConfiguracaoIA | undefined;
  politica: PoliticaIA | undefined;
  carregando: boolean;
  erro: unknown;
  aoTentarNovamente: () => void;
  tentando: boolean;
}) {
  const sessao = useSessaoAtiva();
  const podeConfigurar = podeConfigurarIA(sessao);
  const podeIndexar = podeIndexarDocumentos(sessao);

  if (carregando) return <CarregandoBloco rotulo="Carregando a política e a configuração…" />;
  if (!config || !politica) return <EstadoErro erro={erro} aoTentarNovamente={aoTentarNovamente} tentando={tentando} />;

  const aceite = situacaoPolitica(config);
  const percentual = percentualDecimal(config.gasto_mes_usd, config.orcamento_mensal_usd);

  return (
    <div className="space-y-8">
      <Secao id="ia-politica" titulo={`Política de uso (versão ${politica.versao})`}>
        <div className="space-y-4 rounded-md border bg-surface p-4 sm:p-5">
          <p className="whitespace-pre-line text-sm leading-6">{politica.texto}</p>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Classificações usadas nas respostas</h3>
            <ul className="flex flex-wrap gap-2">
              {Object.keys(politica.classificacoes).map((codigo) => (
                <li key={codigo}>
                  <SeloClassificacao codigo={codigo} rotulos={politica.classificacoes} />
                </li>
              ))}
            </ul>
          </div>
          <p className="text-sm">
            {aceite === "vigente" ? (
              <Badge variant="sucesso">Política vigente aceita</Badge>
            ) : aceite === "desatualizada" ? (
              <Badge variant="aviso">Aceite de versão anterior ({config.politica_versao}) — novo aceite necessário</Badge>
            ) : (
              <Badge variant="neutro">Política ainda não aceita pela organização</Badge>
            )}{" "}
            {config.aceita_em ? (
              <span className="text-muted-foreground">
                Último aceite em <time dateTime={config.aceita_em}>{formatarInstante(config.aceita_em)}</time> (horário de
                Brasília).
              </span>
            ) : null}
          </p>
        </div>
      </Secao>

      <Secao id="ia-situacao" titulo="Situação na organização">
        <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-4">
          <Dado termo="Assistente">
            {config.habilitada ? <Badge variant="sucesso">Habilitado</Badge> : <Badge variant="neutro">Desabilitado</Badge>}
          </Dado>
          <Dado termo="Modo de resposta">
            <SeloModo modo={config.modo} provedor={config.provedor} />
          </Dado>
          <Dado termo="Provedor no servidor">
            {config.provedor_configurado ? (
              <>
                {rotuloProvedor(config.provedor)}
                {config.modelo ? <span className="block break-all text-xs text-muted-foreground">{config.modelo}</span> : null}
              </>
            ) : (
              "Nenhum (modo extrativo, sem envio a terceiros)"
            )}
          </Dado>
          <Dado termo="Orçamento mensal">{formatarUsd(config.orcamento_mensal_usd)}</Dado>
        </dl>
        <BarraUso
          rotulo="Gasto no mês corrente (calendário UTC)"
          valor={`${formatarUsd(config.gasto_mes_usd)} de ${formatarUsd(config.orcamento_mensal_usd)}`}
          percentual={percentual}
          acima={percentual !== null && percentual >= 100}
          rotuloAcima="Orçamento do mês atingido"
          nota={
            percentual === null
              ? "Orçamento zero: com provedor configurado, as respostas ficam no modo extrativo."
              : "Ao atingir o orçamento, as respostas voltam ao modo extrativo até o mês seguinte."
          }
        />
        <p className="text-xs leading-5 text-muted-foreground">
          Valores em dólares americanos (US$), somados pelo servidor a partir do custo registrado de cada resposta.
        </p>
      </Secao>

      <Secao id="ia-configurar" titulo="Habilitar e definir orçamento">
        {podeConfigurar ? (
          <FormularioConfiguracao key={config.politica_atual} config={config} versao={politica.versao} />
        ) : (
          <Alert variant="info" titulo="Somente o administrador da organização altera esta configuração" />
        )}
      </Secao>

      {podeIndexar ? (
        <Secao
          id="ia-indexar"
          titulo="Indexação de documentos"
          descricao="Extrai o texto das versões de documentos ainda não indexadas para que o assistente possa encontrá-las. Arquivos sem texto extraível ou de tipo não suportado são contados à parte."
        >
          <Indexacao />
        </Secao>
      ) : null}
    </div>
  );
}

function FormularioConfiguracao({ config, versao }: { config: ConfiguracaoIA; versao: string }) {
  const salvar = useSalvarConfiguracaoIA();
  const sessao = useSessaoAtiva();
  const assinatura = useAssinatura();
  const limitePlano = assinatura.data?.plano.max_orcamento_ia_usd ?? null;
  const [habilitada, setHabilitada] = useState(config.habilitada);
  const [aceite, setAceite] = useState(false);
  const [orcamento, setOrcamento] = useState(decimalParaCampo(config.orcamento_mensal_usd));
  const [erros, setErros] = useState<{ aceite?: string; orcamento?: string }>({});

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarConfiguracaoIA({ habilitada, aceite, orcamento }, limitePlano);
    setErros(resultado.erros);
    if (!resultado.dados) {
      document.getElementById(resultado.erros.aceite ? "ia-aceite" : "ia-orcamento")?.focus();
      return;
    }
    salvar.mutate(resultado.dados, { onSuccess: () => setAceite(false) });
  }

  return (
    <form noValidate onSubmit={enviar} className="space-y-4 rounded-md border bg-surface p-4 sm:p-5">
      <label className="flex items-start gap-3 text-sm leading-6">
        <input
          type="checkbox"
          className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
          checked={habilitada}
          onChange={(e) => setHabilitada(e.target.checked)}
        />
        <span>
          <span className="font-medium">Habilitar o assistente IA nesta organização</span>
          <span className="block text-xs text-muted-foreground">
            Desabilitar bloqueia novas perguntas; o histórico continua disponível para auditoria.
          </span>
        </span>
      </label>
      <div className="space-y-1">
        <label className="flex items-start gap-3 text-sm leading-6">
          <input
            id="ia-aceite"
            type="checkbox"
            className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
            checked={aceite}
            aria-invalid={erros.aceite ? true : undefined}
            aria-describedby={erros.aceite ? "ia-aceite-erro" : undefined}
            onChange={(e) => {
              setAceite(e.target.checked);
              if (erros.aceite) setErros((atual) => ({ ...atual, aceite: undefined }));
            }}
          />
          <span>
            Li e aceito a política de uso do assistente IA (versão {versao}) em nome da organização.
            <span className="block text-xs text-muted-foreground">
              Obrigatório para habilitar; o aceite é registrado com {sessao.usuario.nome} e a data.
            </span>
          </span>
        </label>
        <FieldError id="ia-aceite-erro">{erros.aceite}</FieldError>
      </div>
      <Campo
        id="ia-orcamento"
        rotulo="Orçamento mensal (dólares americanos — US$)"
        erro={erros.orcamento}
        descricao={
          limitePlano
            ? `Formato 50,00. Limite do plano: ${formatarUsd(limitePlano)}. Zero mantém o modo extrativo.`
            : "Formato 50,00. Zero mantém o modo extrativo."
        }
      >
        {(controle) => (
          <div className="flex max-w-xs items-center gap-2">
            <span aria-hidden="true" className="text-sm text-muted-foreground">
              US$
            </span>
            <Input
              {...controle}
              inputMode="decimal"
              value={orcamento}
              onChange={(e) => {
                setOrcamento(e.target.value);
                if (erros.orcamento) setErros((atual) => ({ ...atual, orcamento: undefined }));
              }}
            />
          </div>
        )}
      </Campo>
      <AlertaProblema problema={salvar.isError ? problemaDe(salvar.error) : null} />
      {salvar.isSuccess ? (
        <Alert variant="sucesso" titulo="Configuração salva">
          Assistente {salvar.data.habilitada ? "habilitado" : "desabilitado"}; orçamento mensal de{" "}
          {formatarUsd(salvar.data.orcamento_mensal_usd)}.
        </Alert>
      ) : null}
      <Button type="submit" carregando={salvar.isPending}>
        {salvar.isPending ? null : <Save aria-hidden="true" />}
        {salvar.isPending ? "Salvando…" : "Salvar configuração"}
      </Button>
    </form>
  );
}

function Indexacao() {
  const indexar = useIndexarDocumentos();
  return (
    <div className="space-y-3 rounded-md border bg-surface p-4 sm:p-5">
      <Button variant="secondary" carregando={indexar.isPending} onClick={() => indexar.mutate()}>
        {indexar.isPending ? null : <DatabaseZap aria-hidden="true" />}
        {indexar.isPending ? "Indexando…" : "Indexar documentos pendentes"}
      </Button>
      <AlertaProblema problema={indexar.isError ? problemaDe(indexar.error) : null} />
      {indexar.isSuccess ? (
        <div role="status" className="space-y-2">
          <p className="text-sm font-medium">Indexação concluída</p>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-5">
            <Dado termo="Versões analisadas">{formatarInteiro(indexar.data.versoes)}</Dado>
            <Dado termo="Indexadas">{formatarInteiro(indexar.data.indexadas)}</Dado>
            <Dado termo="Sem texto">{formatarInteiro(indexar.data.sem_texto)}</Dado>
            <Dado termo="Não suportadas">{formatarInteiro(indexar.data.nao_suportadas)}</Dado>
            <Dado termo="Falhas">{formatarInteiro(indexar.data.falhas)}</Dado>
          </dl>
        </div>
      ) : null}
    </div>
  );
}
