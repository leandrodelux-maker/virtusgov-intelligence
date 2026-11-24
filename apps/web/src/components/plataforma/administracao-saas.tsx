"use client";

import { Activity, Building2, Inbox, Layers, ShieldAlert, Users } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { EstadoVazio } from "@/components/dados/estados";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { ehAdminPlataforma, useSessaoAtiva } from "@/components/shell/contexto";
import { ListaAbas, PainelAba, type Aba } from "@/components/ui/abas";

import { AbaOperacao } from "./aba-operacao";
import { AbaOrganizacoes } from "./aba-organizacoes";
import { AbaPlanos } from "./aba-planos";
import { AbaSolicitacoes } from "./aba-solicitacoes";
import { AbaUsuarios } from "./aba-usuarios";

const ABAS = ["organizacoes", "usuarios", "solicitacoes", "planos", "operacao"] as const;
type IdAba = (typeof ABAS)[number];
const LISTA_ABAS: readonly Aba<IdAba>[] = [
  { id: "organizacoes", rotulo: "Organizações", icone: Building2 },
  { id: "usuarios", rotulo: "Usuários", icone: Users },
  { id: "solicitacoes", rotulo: "Solicitações de acesso", icone: Inbox },
  { id: "planos", rotulo: "Planos", icone: Layers },
  { id: "operacao", rotulo: "Operação", icone: Activity },
];

/**
 * Administração SaaS (etapas 14 e 16, só administrador da plataforma): organizações com plano e
 * uso, mudança de plano com motivo, suspensão/reativação, faturas manuais em BRL, encerramento
 * solicitado; usuários (bloquear/reativar, redefinir MFA); solicitações de acesso; planos;
 * métricas de operação. Toda ação de impacto pede
 * confirmação e fica na auditoria da organização afetada. A aba fica na URL (?aba=).
 */
export function AdministracaoSaas() {
  const sessao = useSessaoAtiva();
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const aba = ABAS.find((a) => a === params.get("aba")) ?? "organizacoes";

  function selecionarAba(nova: IdAba) {
    router.replace(nova === "organizacoes" ? caminho : `${caminho}?aba=${nova}`, { scroll: false });
  }

  if (!ehAdminPlataforma(sessao)) {
    return (
      <div className="space-y-6">
        <CabecalhoPagina secao="Plataforma" titulo="Administração SaaS" />
        <EstadoVazio icone={ShieldAlert} titulo="Acesso restrito à administração da plataforma">
          <p>Esta área é exclusiva do administrador global da plataforma. Para assuntos da sua organização, use Configurações.</p>
        </EstadoVazio>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Plataforma"
        titulo="Administração SaaS"
        descricao="Planos, organizações, usuários, cobrança manual em reais, solicitações de acesso e saúde da operação. Ações sobre uma organização ficam na trilha de auditoria dela; nada aqui apaga dados."
      />
      <div>
        <ListaAbas idBase="admin" rotulo="Seções da administração" abas={LISTA_ABAS} ativa={aba} aoSelecionar={selecionarAba} />
        <PainelAba idBase="admin" id="organizacoes" ativa={aba === "organizacoes"}>
          {aba === "organizacoes" ? <AbaOrganizacoes /> : null}
        </PainelAba>
        <PainelAba idBase="admin" id="usuarios" ativa={aba === "usuarios"}>
          {aba === "usuarios" ? <AbaUsuarios /> : null}
        </PainelAba>
        <PainelAba idBase="admin" id="solicitacoes" ativa={aba === "solicitacoes"}>
          {aba === "solicitacoes" ? <AbaSolicitacoes /> : null}
        </PainelAba>
        <PainelAba idBase="admin" id="planos" ativa={aba === "planos"}>
          {aba === "planos" ? <AbaPlanos /> : null}
        </PainelAba>
        <PainelAba idBase="admin" id="operacao" ativa={aba === "operacao"}>
          {aba === "operacao" ? <AbaOperacao /> : null}
        </PainelAba>
      </div>
    </div>
  );
}
