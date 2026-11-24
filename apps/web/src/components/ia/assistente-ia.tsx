"use client";

import { Building2, History, MessageSquareText, ScrollText } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { EstadoVazio } from "@/components/dados/estados";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { ListaAbas, PainelAba, type Aba } from "@/components/ui/abas";
import { useConfiguracaoIA, usePoliticaIA } from "@/lib/ia";

import { AbaConfiguracaoIA } from "./aba-configuracao";
import { AbaHistorico } from "./aba-historico";
import { AbaPerguntar } from "./aba-perguntar";

const ABAS = ["perguntar", "historico", "configuracao"] as const;
type IdAba = (typeof ABAS)[number];
const LISTA_ABAS: readonly Aba<IdAba>[] = [
  { id: "perguntar", rotulo: "Perguntar", icone: MessageSquareText },
  { id: "historico", rotulo: "Histórico e revisão", icone: History },
  { id: "configuracao", rotulo: "Política e configuração", icone: ScrollText },
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Assistente IA documental (etapa 12): pergunta com dossiê opcional, resposta com verificações,
 * afirmações citadas, lacunas e alertas; histórico com revisão humana; política, orçamento (USD)
 * e indexação. A aba fica na URL (?aba=); `?dossie=` pré-seleciona um dossiê.
 */
export function AssistenteIA() {
  const sessao = useSessaoAtiva();
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const aba = ABAS.find((a) => a === params.get("aba")) ?? "perguntar";
  const dossie = params.get("dossie");
  const temOrganizacao = Boolean(sessao.organizacao_ativa);
  const politica = usePoliticaIA();
  const config = useConfiguracaoIA();

  function selecionarAba(nova: IdAba) {
    const novo = new URLSearchParams(params.toString());
    if (nova === "perguntar") novo.delete("aba");
    else novo.set("aba", nova);
    const texto = novo.toString();
    router.replace(texto ? `${caminho}?${texto}` : caminho, { scroll: false });
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Gestão"
        titulo="Assistente IA documental"
        descricao="Perguntas sobre dossiês, documentos e dados oficiais, respondidas somente com fontes citadas e trechos literais, com lacunas explícitas e registro para auditoria."
      />
      <Alert variant="info" titulo="A IA não autoriza despesas">
        O assistente organiza evidências e cita fontes; não autoriza despesas, não aprova planos e não substitui
        parecer jurídico ou contábil. A decisão cabe ao ordenador de despesa, e toda resposta exige revisão humana.
      </Alert>

      {!temOrganizacao ? (
        <EstadoVazio icone={Building2} titulo="Selecione uma organização">
          <p>O assistente trabalha com os documentos e a política de uma organização. Escolha a organização ativa no cabeçalho.</p>
        </EstadoVazio>
      ) : (
        <div>
          <ListaAbas idBase="ia" rotulo="Seções do assistente IA" abas={LISTA_ABAS} ativa={aba} aoSelecionar={selecionarAba} />
          <PainelAba idBase="ia" id="perguntar" ativa={aba === "perguntar"}>
            <AbaPerguntar
              config={config.data}
              carregando={config.isPending}
              erro={config.error}
              aoTentarNovamente={() => config.refetch()}
              tentando={config.isFetching}
              rotulos={politica.data?.classificacoes}
              dossieInicial={dossie && UUID.test(dossie) ? dossie : null}
              aoAbrirConfiguracao={() => selecionarAba("configuracao")}
            />
          </PainelAba>
          <PainelAba idBase="ia" id="historico" ativa={aba === "historico"}>
            {aba === "historico" ? <AbaHistorico rotulos={politica.data?.classificacoes} /> : null}
          </PainelAba>
          <PainelAba idBase="ia" id="configuracao" ativa={aba === "configuracao"}>
            <AbaConfiguracaoIA
              config={config.data}
              politica={politica.data}
              carregando={config.isPending || politica.isPending}
              erro={config.error ?? politica.error}
              aoTentarNovamente={() => {
                void config.refetch();
                void politica.refetch();
              }}
              tentando={config.isFetching || politica.isFetching}
            />
          </PainelAba>
        </div>
      )}
    </div>
  );
}
