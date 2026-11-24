"use client";

import { Building2, ChevronRight, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { problemaDe } from "@/lib/api";
import {
  destinoAposAutenticacao,
  regraSessaoVerificada,
  rotuloPapel,
  rotuloTipoOrganizacao,
  ROTAS,
} from "@/lib/auth";
import { cn } from "@/lib/utils";
import { useGuarda, useTrocarOrganizacao } from "@/lib/session";

import { BotaoSair } from "./botao-sair";
import { AlertaProblema, ErroDeSessao, EstadoCarregando } from "./estados";

export function SelecaoOrganizacao() {
  const router = useRouter();
  const guarda = useGuarda(regraSessaoVerificada);
  const trocar = useTrocarOrganizacao();
  const [escolhida, setEscolhida] = useState<string | null>(null);

  if (guarda.erro) {
    return (
      <ErroDeSessao
        erro={guarda.erro}
        aoTentarNovamente={() => guarda.recarregar()}
        tentando={guarda.recarregando}
      />
    );
  }
  if (!guarda.sessao) return <EstadoCarregando />;

  const { organizacoes, organizacao_ativa } = guarda.sessao;

  function selecionar(organizacaoId: string) {
    if (trocar.isPending) return;
    setEscolhida(organizacaoId);
    trocar.mutate(organizacaoId, {
      onSuccess: (sessao) => router.replace(destinoAposAutenticacao(sessao, guarda.convitePendente)),
      onError: (e) => {
        if (problemaDe(e).codigo === "mfa_pendente") router.replace(ROTAS.verificacao);
      },
    });
  }

  if (organizacoes.length === 0) {
    return (
      <div className="space-y-6">
        <Alert variant="info" titulo="Nenhuma organização disponível">
          A sua conta ainda não está vinculada a uma organização ativa. Peça ao administrador da
          sua organização que envie um convite para o seu e-mail.
        </Alert>
        <BotaoSair />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AlertaProblema problema={trocar.isError ? problemaDe(trocar.error) : null} />
      <ul
        className="divide-y overflow-hidden rounded-md border bg-surface"
        aria-label="Organizações disponíveis"
      >
        {organizacoes.map((org) => {
          const ativa = org.id === organizacao_ativa;
          const carregando = trocar.isPending && escolhida === org.id;
          return (
            <li key={org.id}>
              <button
                type="button"
                onClick={() => selecionar(org.id)}
                aria-busy={carregando || undefined}
                aria-disabled={trocar.isPending || undefined}
                aria-current={ativa ? "true" : undefined}
                className={cn(
                  "flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors",
                  "hover:bg-surface-muted aria-disabled:cursor-progress",
                  // contorno de foco por dentro: a lista recorta o que passa da borda
                  "focus-visible:-outline-offset-2",
                )}
              >
                <Building2 className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium leading-6 break-words">{org.nome}</span>
                  <span className="block text-sm text-muted-foreground">
                    {rotuloTipoOrganizacao(org.tipo)} · {rotuloPapel(org.papel)}
                    {ativa ? " · Organização atual" : null}
                  </span>
                </span>
                {carregando ? (
                  <LoaderCircle
                    className="size-4 shrink-0 animate-spin text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="border-t pt-5 text-sm">
        <BotaoSair variant="link" rotulo="Sair da conta" />
      </div>
    </div>
  );
}
