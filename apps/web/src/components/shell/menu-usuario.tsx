"use client";

import { KeyRound, LogOut, Monitor, Moon, ShieldCheck, Sun } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { classeItemSuspenso, Suspenso } from "@/components/ui/suspenso";
import { problemaDe, type SessaoOut } from "@/lib/api";
import { rotuloPapel, ROTAS } from "@/lib/auth";
import { useSair } from "@/lib/session";
import { useTema, type PreferenciaTema } from "@/lib/tema";
import { cn } from "@/lib/utils";

const OPCOES_TEMA: { valor: PreferenciaTema; rotulo: string; icone: typeof Sun }[] = [
  { valor: "claro", rotulo: "Claro", icone: Sun },
  { valor: "escuro", rotulo: "Escuro", icone: Moon },
  { valor: "sistema", rotulo: "Sistema", icone: Monitor },
];

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  const primeira = partes[0]?.[0] ?? "";
  const ultima = partes.length > 1 ? (partes.at(-1)?.[0] ?? "") : "";
  return (primeira + ultima).toUpperCase() || "?";
}

/** Menu do usuário: identificação, segurança da conta, tema e saída. */
export function MenuUsuario({ sessao }: { sessao: SessaoOut }) {
  const router = useRouter();
  const sair = useSair();
  const { preferencia, definir } = useTema();
  const { usuario, papel } = sessao;
  const organizacaoAtiva =
    sessao.organizacoes.find((o) => o.id === sessao.organizacao_ativa) ?? null;

  return (
    <Suspenso
      classeGatilho="flex size-9 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 font-display text-xs font-bold text-foreground transition-colors hover:border-primary hover:bg-primary/15"
      classePainel="w-76"
      gatilho={
        <>
          <span aria-hidden="true">{iniciais(usuario.nome)}</span>
          <span className="sr-only">Menu do usuário: {usuario.nome}</span>
        </>
      }
    >
      {(fechar) => (
        <div>
          <div className="border-b px-3.5 pb-3 pt-2">
            <p className="break-words font-display text-sm font-semibold">{usuario.nome}</p>
            <p className="break-all text-xs text-muted-foreground">{usuario.email}</p>
            {organizacaoAtiva ? (
              <p className="mt-1.5 break-words text-xs font-medium text-foreground">
                {organizacaoAtiva.nome}
              </p>
            ) : null}
            <p className="mt-0.5 text-xs text-muted-foreground">
              {sessao.organizacao_ativa ? rotuloPapel(papel) : "Sem organização ativa"}
              {usuario.admin_plataforma ? " · Administração da plataforma" : ""}
            </p>
          </div>

          <div className="border-b py-1">
            <Link
              href={ROTAS.configurarMfa}
              onClick={() => fechar()}
              className={classeItemSuspenso}
            >
              {usuario.mfa_ativo ? (
                <ShieldCheck aria-hidden="true" className="text-success" />
              ) : (
                <KeyRound aria-hidden="true" />
              )}
              <span>
                Verificação em duas etapas
                <span className="block text-xs text-muted-foreground">
                  {usuario.mfa_ativo ? "Ativa" : "Não configurada — configurar agora"}
                </span>
              </span>
            </Link>
          </div>

          <fieldset className="border-b px-3.5 py-2.5">
            <legend className="sr-only">Tema da interface</legend>
            <p aria-hidden="true" className="pb-1.5 text-xs font-semibold text-muted-foreground">
              Tema
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {OPCOES_TEMA.map(({ valor, rotulo, icone: Icone }) => (
                <button
                  key={valor}
                  type="button"
                  aria-pressed={preferencia === valor}
                  onClick={() => definir(valor)}
                  className={cn(
                    "flex h-8 items-center justify-center gap-1.5 rounded-lg border text-xs transition-colors",
                    preferencia === valor
                      ? "border-primary bg-primary/10 font-medium text-foreground"
                      : "border-border text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                  )}
                >
                  <Icone className="size-3.5" aria-hidden="true" />
                  {rotulo}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="py-1">
            <button
              type="button"
              aria-busy={sair.isPending || undefined}
              onClick={async () => {
                try {
                  await sair.mutateAsync();
                } catch {
                  return;
                }
                router.replace(ROTAS.entrar);
              }}
              className={classeItemSuspenso}
            >
              <LogOut aria-hidden="true" />
              {sair.isPending ? "Saindo…" : "Sair"}
            </button>
            {sair.isError ? (
              <p role="alert" className="px-3.5 pb-2 text-xs text-danger">
                {problemaDe(sair.error).detalhe}
              </p>
            ) : null}
          </div>
        </div>
      )}
    </Suspenso>
  );
}
