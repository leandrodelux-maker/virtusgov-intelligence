"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { problemaDe, type MfaConfiguracaoOut, type ProblemaApi } from "@/lib/api";
import { destinoAposAutenticacao, regraSessaoVerificada, validarCodigo } from "@/lib/auth";
import { useAtivarMfa, useConfigurarMfa, useGuarda } from "@/lib/session";

import { BotaoCopiar } from "./botao-copiar";
import { BotaoSair } from "./botao-sair";
import { CabecalhoAuth } from "./cabecalho";
import { CampoCodigo } from "./campo-codigo";
import { CodigosRecuperacao } from "./codigos-recuperacao";
import { AlertaProblema, ErroDeSessao, EstadoCarregando } from "./estados";

const SECAO = "Segurança da conta";
const ID_CODIGO = "mfa-codigo";

/** "JBSWY3DPEHPK3PXP" → "JBSW Y3DP EHPK 3PXP" (facilita a digitação manual). */
function agruparEmBlocos(segredo: string): string {
  return segredo.match(/.{1,4}/g)?.join(" ") ?? segredo;
}

export function ConfiguracaoMfa() {
  const guarda = useGuarda(regraSessaoVerificada);
  const configurar = useConfigurarMfa();
  const ativar = useAtivarMfa();

  if (guarda.erro) {
    return (
      <>
        <CabecalhoAuth secao={SECAO} titulo="Verificação em duas etapas" />
        <ErroDeSessao
          erro={guarda.erro}
          aoTentarNovamente={() => guarda.recarregar()}
          tentando={guarda.recarregando}
        />
      </>
    );
  }
  if (!guarda.sessao) return <EstadoCarregando />;

  const sessao = guarda.sessao;
  const proximaEtapa = destinoAposAutenticacao(sessao, guarda.convitePendente);

  if (sessao.usuario.mfa_ativo) {
    return (
      <>
        <CabecalhoAuth secao={SECAO} titulo="Verificação em duas etapas ativa" />
        <div className="space-y-6">
          {ativar.isSuccess ? (
            <Alert variant="sucesso" titulo="Verificação ativada">
              A partir de agora, o código do aplicativo autenticador será solicitado sempre que
              você entrar. Próximo passo: gere os códigos de recuperação abaixo e guarde-os em
              local seguro.
            </Alert>
          ) : (
            <Alert variant="info">A verificação em duas etapas já está ativa nesta conta.</Alert>
          )}
          <CodigosRecuperacao email={sessao.usuario.email} destaque={ativar.isSuccess} />
          <div className="border-t pt-6">
            <Link href={proximaEtapa} className={buttonVariants({ variant: "primary", size: "lg" })}>
              Continuar
            </Link>
          </div>
        </div>
      </>
    );
  }

  function gerarChave() {
    if (configurar.isPending) return;
    configurar.mutate(undefined, {
      // 409: já ativada em outra aba/sessão — relê a sessão para mostrar o estado real
      onError: (e) => {
        if (problemaDe(e).status === 409) void guarda.recarregar();
      },
    });
  }

  return (
    <>
      <CabecalhoAuth
        secao={SECAO}
        titulo="Ative a verificação em duas etapas"
        descricao="Além da senha, um código temporário gerado no seu celular será solicitado ao entrar."
      />
      <div className="space-y-8">
        {sessao.mfa_obrigatorio ? (
          <Alert variant="aviso" titulo="Obrigatória para administradores">
            O seu perfil de administração exige a verificação em duas etapas. Conclua a
            configuração para continuar.
          </Alert>
        ) : null}

        {configurar.data ? (
          <EtapasDeAtivacao configuracao={configurar.data} ativar={ativar} />
        ) : (
          <div className="space-y-6">
            <ol className="space-y-3 text-sm leading-6">
              {[
                "Instale no seu celular um aplicativo autenticador compatível com TOTP.",
                "Gere a chave de configuração abaixo e adicione-a ao aplicativo.",
                "Digite o código de 6 dígitos exibido no aplicativo para confirmar.",
              ].map((passo, indice) => (
                <li key={passo} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-6 shrink-0 items-center justify-center rounded-sm border text-xs font-semibold text-muted-foreground"
                  >
                    {indice + 1}
                  </span>
                  <span>{passo}</span>
                </li>
              ))}
            </ol>
            <AlertaProblema problema={configurar.isError ? problemaDe(configurar.error) : null} />
            <Button size="lg" carregando={configurar.isPending} onClick={gerarChave}>
              {configurar.isPending ? "Gerando chave…" : "Gerar chave de configuração"}
            </Button>
          </div>
        )}

        <div className="border-t pt-5 text-sm">
          {sessao.mfa_obrigatorio ? (
            <BotaoSair variant="link" rotulo="Sair da conta" />
          ) : (
            <Link
              href={proximaEtapa}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Configurar depois
            </Link>
          )}
        </div>
      </div>
    </>
  );
}

function EtapasDeAtivacao({
  configuracao,
  ativar,
}: {
  configuracao: MfaConfiguracaoOut;
  ativar: ReturnType<typeof useAtivarMfa>;
}) {
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const [problema, setProblema] = useState<ProblemaApi | null>(null);

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (ativar.isPending) return;
    const invalido = validarCodigo(codigo);
    setErro(invalido);
    setProblema(null);
    if (invalido) {
      document.getElementById(ID_CODIGO)?.focus();
      return;
    }
    ativar.mutate(codigo, {
      onError: (e) => {
        const p = problemaDe(e);
        if (p.codigo === "codigo_invalido") {
          setErro(p.detalhe);
          setCodigo("");
          document.getElementById(ID_CODIGO)?.focus();
          return;
        }
        setProblema(p);
      },
    });
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="mfa-passo-1" className="space-y-4">
        <h2 id="mfa-passo-1" className="text-base font-semibold">
          1. Adicione a conta ao aplicativo
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          No aplicativo autenticador, escolha adicionar uma conta e digite a chave abaixo (tipo
          baseado em tempo). Alguns aplicativos também aceitam o endereço de configuração.
        </p>

        <div className="space-y-2">
          <h3 className="text-sm font-medium">Chave para digitação manual</h3>
          <p
            className="select-all break-words rounded-md border bg-surface-muted px-3 py-2.5 font-mono text-sm leading-6 tracking-wide"
          >
            {agruparEmBlocos(configuracao.segredo)}
          </p>
          <BotaoCopiar valor={configuracao.segredo} rotulo="Copiar chave" />
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-medium">Endereço de configuração (otpauth)</h3>
          <p
            className="select-all break-all rounded-md border bg-surface-muted px-3 py-2.5 font-mono text-xs leading-5"
          >
            {configuracao.otpauth_uri}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <BotaoCopiar valor={configuracao.otpauth_uri} rotulo="Copiar endereço" />
            <a
              href={configuracao.otpauth_uri}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Abrir no aplicativo autenticador
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        <Alert variant="aviso">
          Mantenha esta chave em sigilo. Se sair desta página antes de concluir, será necessário
          gerar uma nova chave.
        </Alert>
      </section>

      <section aria-labelledby="mfa-passo-2" className="space-y-4 border-t pt-6">
        <h2 id="mfa-passo-2" className="text-base font-semibold">
          2. Confirme com um código
        </h2>
        <AlertaProblema problema={problema} />
        <form noValidate onSubmit={enviar} className="space-y-5">
          <CampoCodigo id={ID_CODIGO} valor={codigo} aoMudar={setCodigo} erro={erro} />
          <Button type="submit" size="lg" className="w-full" carregando={ativar.isPending}>
            {ativar.isPending ? "Ativando…" : "Ativar verificação"}
          </Button>
        </form>
      </section>
    </div>
  );
}
