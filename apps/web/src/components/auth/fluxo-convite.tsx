"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/password-field";
import { TextField } from "@/components/ui/text-field";
import { errosPorCampo, problemaDe, type AceiteOut, type ProblemaApi, type SessaoOut } from "@/lib/api";
import {
  destinoAposAutenticacao,
  primeiroComErro,
  ROTAS,
  SENHA_MAX,
  SENHA_MIN,
  validarConfirmacao,
  validarNovaSenha,
} from "@/lib/auth";
import {
  descartarConvitePendente,
  guardarConvitePendente,
  useTokenConvitePendente,
} from "@/lib/convite-pendente";
import { useTokenDoFragmento } from "@/lib/fragmento";
import { useAceitarConvite, useSessao, useTrocarOrganizacao } from "@/lib/session";

import { BotaoSair } from "./botao-sair";
import { CabecalhoAuth } from "./cabecalho";
import { AlertaProblema, ErroDeSessao, EstadoCarregando } from "./estados";

const SECAO = "Convite";

type CampoConvite = "nome" | "senha" | "confirmacao";
const ORDEM: readonly CampoConvite[] = ["nome", "senha", "confirmacao"];
const id = (campo: CampoConvite) => `convite-${campo}`;

export function FluxoConvite() {
  const router = useRouter();
  const { token: tokenDoLink, descartar } = useTokenDoFragmento();
  const tokenPendente = useTokenConvitePendente();
  const { sessao, resolvida, erro, recarregar, recarregando } = useSessao();
  const aceitar = useAceitarConvite();
  const [problema, setProblema] = useState<ProblemaApi | null>(null);

  // Link recém-aberto tem prioridade; senão, convite guardado antes do desvio para o login.
  const token = tokenDoLink === undefined ? undefined : (tokenDoLink ?? tokenPendente);

  function esquecerConvite() {
    descartar();
    descartarConvitePendente();
  }

  function aceitarConvite(
    dados: { nome?: string; senha?: string },
    aoFalhar?: (p: ProblemaApi) => void,
  ) {
    if (!token || aceitar.isPending) return;
    setProblema(null);
    aceitar.mutate(
      { token, ...dados },
      {
        onSuccess: () => esquecerConvite(),
        onError: (e) => {
          const p = problemaDe(e);
          if (p.codigo === "convite_invalido") esquecerConvite();
          setProblema(p);
          aoFalhar?.(p);
        },
      },
    );
  }

  /** Guarda o token (sessionStorage, 30 min) e leva ao login com a conta convidada. */
  function entrarParaAceitar() {
    if (!token) return;
    guardarConvitePendente(token);
    router.push(ROTAS.entrar);
  }

  if (aceitar.isSuccess) {
    return <ConviteAceito resultado={aceitar.data} sessao={sessao ?? null} />;
  }

  if (token === undefined || !resolvida) {
    if (erro) {
      return (
        <>
          <CabecalhoAuth secao={SECAO} titulo="Aceitar convite" />
          <ErroDeSessao erro={erro} aoTentarNovamente={() => recarregar()} tentando={recarregando} />
        </>
      );
    }
    return <EstadoCarregando mensagem="Carregando o convite…" />;
  }

  if (!token || problema?.codigo === "convite_invalido") {
    return (
      <>
        <CabecalhoAuth secao={SECAO} titulo="Convite indisponível" />
        <Alert variant="erro" titulo="Convite inválido ou expirado">
          {problema?.detalhe ? `${problema.detalhe} ` : null}
          Abra novamente o link recebido por e-mail ou peça um novo convite ao administrador da
          sua organização.
        </Alert>
        <Link
          href={ROTAS.entrar}
          className={buttonVariants({ variant: "secondary", size: "lg", className: "mt-6" })}
        >
          Ir para entrar
        </Link>
      </>
    );
  }

  const precisaEntrar = problema?.codigo === "login_necessario";

  // ---- com sessão: aceitar com a conta atual
  if (sessao) {
    return (
      <>
        <CabecalhoAuth
          secao={SECAO}
          titulo="Aceitar convite"
          descricao="Confirme para vincular a sua conta à organização que enviou o convite."
        />
        <div className="space-y-6">
          <dl className="rounded-md border bg-surface-muted px-4 py-3 text-sm">
            <dt className="text-muted-foreground">Conta conectada</dt>
            <dd className="mt-1 font-medium">{sessao.usuario.nome}</dd>
            <dd className="break-all text-muted-foreground">{sessao.usuario.email}</dd>
          </dl>
          {precisaEntrar ? (
            <>
              <Alert variant="aviso" role="alert" titulo="Convite de outra conta">
                Este convite foi enviado para outro e-mail. Saia da conta atual e entre com a
                conta convidada para concluir o aceite.
              </Alert>
              <BotaoSair
                variant="primary"
                size="lg"
                rotulo="Sair e entrar com a conta convidada"
                antesDeNavegar={() => guardarConvitePendente(token)}
              />
            </>
          ) : (
            <>
              <AlertaProblema problema={problema} />
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                <Button
                  size="lg"
                  carregando={aceitar.isPending}
                  onClick={() => aceitarConvite({})}
                >
                  {aceitar.isPending ? "Aceitando…" : "Aceitar convite"}
                </Button>
                <BotaoSair
                  variant="ghost"
                  size="lg"
                  rotulo="Usar outra conta"
                  antesDeNavegar={() => guardarConvitePendente(token)}
                />
              </div>
            </>
          )}
        </div>
      </>
    );
  }

  // ---- sem sessão, e-mail já cadastrado: precisa entrar
  if (precisaEntrar) {
    return (
      <>
        <CabecalhoAuth secao={SECAO} titulo="Entre para aceitar o convite" />
        <div className="space-y-6">
          <Alert variant="info" role="alert" titulo="Você já possui uma conta">
            {problema.detalhe} Depois de entrar, você voltará a esta etapa para concluir o aceite.
          </Alert>
          <Button size="lg" className="w-full" onClick={entrarParaAceitar}>
            Entrar para aceitar
          </Button>
        </div>
      </>
    );
  }

  // ---- sem sessão: criar conta
  return (
    <>
      <CabecalhoAuth
        secao={SECAO}
        titulo="Crie a sua conta"
        descricao="Você recebeu um convite para acessar o VirtusGov Intelligence. Informe o seu nome e defina uma senha para concluir."
      />
      <FormularioNovaConta
        enviando={aceitar.isPending}
        problema={problema}
        aoEnviar={aceitarConvite}
      />
      <div className="mt-6 space-y-2 border-t pt-5 text-sm">
        <p className="text-muted-foreground">Já possui conta no VirtusGov?</p>
        <Button variant="link" onClick={entrarParaAceitar}>
          Entrar para aceitar o convite
        </Button>
      </div>
    </>
  );
}

function FormularioNovaConta({
  enviando,
  problema,
  aoEnviar,
}: {
  enviando: boolean;
  problema: ProblemaApi | null;
  aoEnviar: (dados: { nome: string; senha: string }, aoFalhar: (p: ProblemaApi) => void) => void;
}) {
  const [nome, setNome] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erros, setErros] = useState<Partial<Record<CampoConvite, string>>>({});

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const nomeLimpo = nome.trim();
    const novos: Partial<Record<CampoConvite, string>> = {
      nome:
        nomeLimpo.length < 2 || nomeLimpo.length > 120
          ? "Informe um nome entre 2 e 120 caracteres."
          : undefined,
      senha: validarNovaSenha(senha),
      confirmacao: validarConfirmacao(senha, confirmacao),
    };
    setErros(novos);
    const primeiro = primeiroComErro(ORDEM, novos);
    if (primeiro) {
      document.getElementById(id(primeiro))?.focus();
      return;
    }
    aoEnviar({ nome: nomeLimpo, senha }, (p) => {
      if (p.codigo === "senha_fraca") {
        setErros({ senha: p.detalhe });
        document.getElementById(id("senha"))?.focus();
        return;
      }
      const deCampo = errosPorCampo(p);
      setErros({ nome: deCampo.nome, senha: deCampo.senha });
      if (p.codigo === "login_necessario") {
        setSenha("");
        setConfirmacao("");
      }
    });
  }

  const erroGeral = problema && problema.codigo !== "senha_fraca" ? problema : null;

  return (
    <div className="space-y-6">
      <AlertaProblema problema={erroGeral} />
      <form noValidate onSubmit={enviar} className="space-y-5">
        <TextField
          id={id("nome")}
          name="nome"
          rotulo="Nome completo"
          autoComplete="name"
          maxLength={120}
          required
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          erro={erros.nome}
        />
        <PasswordField
          id={id("senha")}
          name="nova-senha"
          rotulo="Senha"
          autoComplete="new-password"
          maxLength={SENHA_MAX}
          required
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
          descricao={`De ${SENHA_MIN} a ${SENHA_MAX} caracteres. Frases longas são mais seguras e fáceis de lembrar.`}
        />
        <PasswordField
          id={id("confirmacao")}
          name="confirmacao"
          rotulo="Confirme a senha"
          autoComplete="new-password"
          maxLength={SENHA_MAX}
          required
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
          erro={erros.confirmacao}
        />
        <Button type="submit" size="lg" className="w-full" carregando={enviando}>
          {enviando ? "Criando conta…" : "Criar conta e aceitar"}
        </Button>
      </form>
    </div>
  );
}

function ConviteAceito({ resultado, sessao }: { resultado: AceiteOut; sessao: SessaoOut | null }) {
  const router = useRouter();
  const trocar = useTrocarOrganizacao();

  if (resultado.conta_criada || !sessao) {
    return (
      <>
        <CabecalhoAuth secao={SECAO} titulo="Conta criada" />
        <div className="space-y-6">
          <Alert variant="sucesso" titulo="Convite aceito">
            A sua conta foi criada e vinculada à organização. Entre com o e-mail que recebeu o
            convite e a senha que você acabou de definir.
          </Alert>
          <Link href={ROTAS.entrar} className={buttonVariants({ variant: "primary", size: "lg" })}>
            Ir para entrar
          </Link>
        </div>
      </>
    );
  }

  const organizacao = sessao.organizacoes.find((o) => o.id === resultado.organizacao_id);

  function acessar() {
    if (trocar.isPending) return;
    trocar.mutate(resultado.organizacao_id, {
      onSuccess: (nova) => router.replace(destinoAposAutenticacao(nova)),
      onError: (e) => {
        if (problemaDe(e).codigo === "mfa_pendente") router.replace(ROTAS.verificacao);
      },
    });
  }

  return (
    <>
      <CabecalhoAuth secao={SECAO} titulo="Convite aceito" />
      <div className="space-y-6">
        <Alert variant="sucesso">
          {organizacao
            ? `A sua conta agora também está vinculada a ${organizacao.nome}.`
            : "A sua conta agora está vinculada à organização que enviou o convite."}
        </Alert>
        <AlertaProblema problema={trocar.isError ? problemaDe(trocar.error) : null} />
        <Button size="lg" carregando={trocar.isPending} onClick={acessar}>
          {trocar.isPending ? "Acessando…" : "Acessar a organização"}
        </Button>
      </div>
    </>
  );
}
