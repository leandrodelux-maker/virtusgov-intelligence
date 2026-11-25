"use client";

import { Building2, Check, ChevronDown, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { classeItemSuspenso, Suspenso } from "@/components/ui/suspenso";
import { problemaDe, type SessaoOut } from "@/lib/api";
import { rotuloPapel, rotuloTipoOrganizacao, ROTAS } from "@/lib/auth";
import { useTrocarOrganizacao } from "@/lib/session";
import { cn } from "@/lib/utils";

/**
 * Seletor de organização ativa (POST /api/v1/sessao/organizacao, com CSRF).
 */
export function SeletorOrganizacao({
  sessao,
  variante = "cabecalho",
}: {
  sessao: SessaoOut;
  variante?: "cabecalho" | "gaveta";
}) {
  const router = useRouter();
  const trocar = useTrocarOrganizacao();
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const { organizacoes, organizacao_ativa } = sessao;
  const ativa = organizacoes.find((o) => o.id === organizacao_ativa) ?? null;
  const nome = ativa?.nome ?? "Nenhuma organização ativa";

  const classeGatilho = cn(
    "flex h-9 min-w-0 items-center gap-2 rounded-lg border px-2.5 text-left text-sm transition-colors",
    variante === "cabecalho"
      ? "max-w-[16rem] border-border bg-surface-subtle hover:border-border-strong hover:bg-surface-muted"
      : "w-full border-sidebar-foreground/25 text-sidebar-foreground hover:bg-sidebar-elevated focus-visible:outline-accent",
  );

  if (organizacoes.length <= 1) {
    return (
      <p
        className={cn(classeGatilho, "cursor-default hover:border-border hover:bg-surface-subtle")}
        title={nome}
      >
        <Building2 className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="sr-only">Organização ativa: </span>
        <span className="truncate font-medium">{nome}</span>
      </p>
    );
  }

  function selecionar(id: string, fechar: () => void) {
    if (trocar.isPending) return;
    if (id === organizacao_ativa) {
      fechar();
      return;
    }
    setEscolhida(id);
    trocar.mutate(id, {
      onSuccess: () => {
        fechar();
        router.replace(ROTAS.painel);
      },
      onError: (erro) => {
        if (problemaDe(erro).codigo === "mfa_pendente") router.replace(ROTAS.verificacao);
      },
    });
  }

  return (
    <Suspenso
      alinhamento={variante === "cabecalho" ? "fim" : "inicio"}
      classeGatilho={classeGatilho}
      classePainel={variante === "gaveta" ? "w-full" : "w-76"}
      gatilho={
        <>
          <Building2
            className={cn(
              "size-4 shrink-0",
              variante === "cabecalho" ? "text-primary" : "text-accent",
            )}
            aria-hidden="true"
          />
          <span className="sr-only">Organização ativa: </span>
          <span className="min-w-0 flex-1 truncate font-medium">{nome}</span>
          <ChevronDown className="size-4 shrink-0 opacity-65" aria-hidden="true" />
        </>
      }
    >
      {(fechar) => (
        <div>
          <p className="px-3.5 pb-1.5 pt-1 text-xs font-semibold text-muted-foreground">
            Trocar de organização
          </p>
          <ul aria-label="Organizações disponíveis">
            {organizacoes.map((org) => {
              const atual = org.id === organizacao_ativa;
              const carregando = trocar.isPending && escolhida === org.id;
              return (
                <li key={org.id}>
                  <button
                    type="button"
                    onClick={() => selecionar(org.id, fechar)}
                    aria-current={atual ? "true" : undefined}
                    aria-busy={carregando || undefined}
                    className={cn(classeItemSuspenso, "items-start")}
                  >
                    <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center text-primary">
                      {carregando ? (
                        <LoaderCircle className="animate-spin" aria-hidden="true" />
                      ) : atual ? (
                        <Check aria-hidden="true" />
                      ) : null}
                    </span>
                    <span className="min-w-0">
                      <span className="block break-words font-medium">{org.nome}</span>
                      <span className="block text-xs text-muted-foreground">
                        {rotuloTipoOrganizacao(org.tipo)} · {rotuloPapel(org.papel)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {trocar.isError ? (
            <p role="alert" className="border-t px-3.5 py-2 text-xs text-danger">
              {problemaDe(trocar.error).detalhe}
            </p>
          ) : null}
        </div>
      )}
    </Suspenso>
  );
}
