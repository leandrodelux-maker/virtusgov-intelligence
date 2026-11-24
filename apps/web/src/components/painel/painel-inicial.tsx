"use client";

import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { BotaoSair } from "@/components/auth/botao-sair";
import { ErroDeSessao, EstadoCarregando } from "@/components/auth/estados";
import { Marca } from "@/components/marca";
import { Alert } from "@/components/ui/alert";
import { regraPainel, rotuloPapel, rotuloTipoOrganizacao, ROTAS } from "@/lib/auth";
import { useGuarda } from "@/lib/session";

const linkClasse = "text-sm font-medium text-primary underline-offset-4 hover:underline";

function Item({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-4 sm:px-5">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {termo}
      </dt>
      <dd className="mt-2 space-y-1 text-sm">{children}</dd>
    </div>
  );
}

/** Página protegida mínima: identifica sessão e organização. O shell completo vem depois. */
export function PainelInicial() {
  const guarda = useGuarda(regraPainel);

  if (guarda.erro || !guarda.sessao) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
        {guarda.erro ? (
          <ErroDeSessao
            erro={guarda.erro}
            aoTentarNovamente={() => guarda.recarregar()}
            tentando={guarda.recarregando}
          />
        ) : (
          <EstadoCarregando />
        )}
      </div>
    );
  }

  const { usuario, organizacoes, organizacao_ativa, papel } = guarda.sessao;
  const organizacao = organizacoes.find((o) => o.id === organizacao_ativa) ?? null;

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:text-foreground"
      >
        Pular para o conteúdo
      </a>
      <header className="bg-sidebar text-sidebar-foreground">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Marca variante="sidebar" />
          <div className="flex min-w-0 items-center gap-4">
            <span className="hidden min-w-0 truncate text-sm sm:block">{usuario.nome}</span>
            <BotaoSair size="sm" />
          </div>
        </div>
      </header>

      <main id="conteudo" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 lg:py-12">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Painel</p>
          <h1 className="text-2xl font-semibold leading-tight tracking-tight text-balance sm:text-3xl">
            {organizacao ? organizacao.nome : "Nenhuma organização ativa"}
          </h1>
          {organizacao ? (
            <p className="text-sm text-muted-foreground">
              {rotuloTipoOrganizacao(organizacao.tipo)} · Você atua como {rotuloPapel(papel)}
            </p>
          ) : null}
        </div>

        {!organizacao ? (
          <Alert variant="info" className="mt-6" titulo="Organização não selecionada">
            {organizacoes.length > 0 ? (
              <>
                Selecione a organização em que deseja trabalhar.{" "}
                <Link href={ROTAS.selecionarOrganizacao} className={linkClasse}>
                  Selecionar organização
                </Link>
              </>
            ) : (
              "A sua conta ainda não está vinculada a uma organização ativa. Peça ao administrador da sua organização que envie um convite para o seu e-mail."
            )}
          </Alert>
        ) : null}

        <section aria-labelledby="sessao-titulo" className="mt-8">
          <h2 id="sessao-titulo" className="sr-only">
            Dados da sessão
          </h2>
          <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 lg:grid-cols-4">
            <Item termo="Usuário">
              <p className="font-medium break-words">{usuario.nome}</p>
              <p className="break-all text-muted-foreground">{usuario.email}</p>
              {usuario.admin_plataforma ? (
                <p className="text-muted-foreground">Administração da plataforma</p>
              ) : null}
            </Item>
            <Item termo="Organização ativa">
              <p className="font-medium break-words">{organizacao?.nome ?? "Não selecionada"}</p>
              {organizacoes.length > 1 ? (
                <Link href={ROTAS.selecionarOrganizacao} className={linkClasse}>
                  Trocar organização
                </Link>
              ) : null}
            </Item>
            <Item termo="Papel">
              <p className="font-medium">{organizacao ? rotuloPapel(papel) : "—"}</p>
            </Item>
            <Item termo="Verificação em duas etapas">
              <p className="font-medium">{usuario.mfa_ativo ? "Ativa" : "Não configurada"}</p>
              {usuario.mfa_ativo ? null : (
                <Link href={ROTAS.configurarMfa} className={linkClasse}>
                  Configurar agora
                </Link>
              )}
            </Item>
          </dl>
        </section>

        <section
          aria-labelledby="modulos-titulo"
          className="mt-8 rounded-md border border-dashed border-input bg-surface px-6 py-12 text-center"
        >
          <LayoutGrid className="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
          <h2 id="modulos-titulo" className="mt-4 text-base font-semibold">
            Nenhum módulo disponível ainda
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            Os módulos de dados serão disponibilizados nas próximas etapas. Cada informação exibida
            trará fonte, cobertura e data de atualização identificadas.
          </p>
        </section>
      </main>
    </div>
  );
}
