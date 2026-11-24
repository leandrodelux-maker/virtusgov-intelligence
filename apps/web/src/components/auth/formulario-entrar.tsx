"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/password-field";
import { TextField } from "@/components/ui/text-field";
import { errosPorCampo, problemaDe, type ProblemaApi } from "@/lib/api";
import { destinoAposAutenticacao, primeiroComErro, ROTAS, validarEmail } from "@/lib/auth";
import { useConvitePendente } from "@/lib/convite-pendente";
import { useEntrar, useRedirecionar, useSessao } from "@/lib/session";

import { AlertaProblema, EstadoCarregando } from "./estados";

type CampoEntrar = "email" | "senha";
const ORDEM: readonly CampoEntrar[] = ["email", "senha"];
const id = (campo: CampoEntrar) => `entrar-${campo}`;

export function FormularioEntrar() {
  const { sessao } = useSessao();
  const convitePendente = useConvitePendente();
  // Sessão já existente (ou recém-criada pelo login): segue para a próxima etapa do fluxo.
  const alvo = sessao ? destinoAposAutenticacao(sessao, convitePendente) : null;
  useRedirecionar(alvo);

  const entrar = useEntrar();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erros, setErros] = useState<Partial<Record<CampoEntrar, string>>>({});
  const [problema, setProblema] = useState<ProblemaApi | null>(null);

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (entrar.isPending) return;
    const novos: Partial<Record<CampoEntrar, string>> = {
      email: validarEmail(email),
      senha: senha ? undefined : "Informe a sua senha.",
    };
    setErros(novos);
    setProblema(null);
    const primeiro = primeiroComErro(ORDEM, novos);
    if (primeiro) {
      document.getElementById(id(primeiro))?.focus();
      return;
    }
    entrar.mutate(
      { email: email.trim(), senha },
      {
        onError: (erro) => {
          const p = problemaDe(erro);
          const deCampo = errosPorCampo(p);
          setErros({ email: deCampo.email, senha: deCampo.senha });
          setProblema(p);
          if (p.codigo === "credenciais_invalidas") {
            setSenha("");
            document.getElementById(id("senha"))?.focus();
          }
        },
      },
    );
  }

  if (alvo) return <EstadoCarregando mensagem="Acessando o ambiente…" />;

  return (
    <div className="space-y-6">
      {convitePendente ? (
        <Alert variant="info" titulo="Convite aguardando aceite">
          Entre com a conta do e-mail que recebeu o convite. Em seguida, você poderá concluir o
          aceite.
        </Alert>
      ) : null}

      <AlertaProblema problema={problema} />

      <form noValidate onSubmit={enviar} className="space-y-5">
        <TextField
          id={id("email")}
          name="email"
          rotulo="E-mail"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          erro={erros.email}
        />
        <PasswordField
          id={id("senha")}
          name="senha"
          rotulo="Senha"
          autoComplete="current-password"
          maxLength={128}
          required
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
        />
        <Button type="submit" size="lg" className="w-full" carregando={entrar.isPending}>
          {entrar.isPending ? "Entrando…" : "Entrar"}
        </Button>
      </form>

      <div className="space-y-3 border-t pt-5 text-sm">
        <Link
          href={ROTAS.recuperarSenha}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Esqueci minha senha
        </Link>
        <p className="leading-6 text-muted-foreground">
          O acesso é concedido por convite do administrador da sua organização.
        </p>
        <p className="leading-6 text-muted-foreground">
          Sua instituição ainda não usa o VirtusGov?{" "}
          <Link href="/solicitar-acesso" className="font-medium text-primary underline-offset-4 hover:underline">
            Solicitar acesso institucional
          </Link>
        </p>
      </div>
    </div>
  );
}
