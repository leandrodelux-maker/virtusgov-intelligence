"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/password-field";
import { api, errosPorCampo, executar, problemaDe, type ProblemaApi } from "@/lib/api";
import {
  primeiroComErro,
  ROTAS,
  SENHA_MAX,
  SENHA_MIN,
  validarConfirmacao,
  validarNovaSenha,
} from "@/lib/auth";
import { useTokenDoFragmento } from "@/lib/fragmento";
import { CHAVE_SESSAO } from "@/lib/session";

import { AlertaProblema, EstadoCarregando } from "./estados";

type CampoRedefinir = "senha" | "confirmacao";
const ORDEM: readonly CampoRedefinir[] = ["senha", "confirmacao"];
const id = (campo: CampoRedefinir) => `redefinir-${campo}`;

/** Limites do contrato (RedefinicaoIn.token: 20 a 100 caracteres). */
function tokenPlausivel(token: string) {
  return token.length >= 20 && token.length <= 100;
}

function LinkInvalido({ detalhe }: { detalhe?: string }) {
  return (
    <div className="space-y-6">
      <Alert variant="erro" titulo="Link inválido ou expirado">
        {detalhe ??
          "Abra novamente o link recebido por e-mail ou solicite uma nova redefinição de senha."}
      </Alert>
      <Link
        href={ROTAS.recuperarSenha}
        className={buttonVariants({ variant: "primary", size: "lg" })}
      >
        Solicitar novo link
      </Link>
    </div>
  );
}

export function FormularioRedefinir() {
  const queryClient = useQueryClient();
  const { token, descartar } = useTokenDoFragmento();
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erros, setErros] = useState<Partial<Record<CampoRedefinir, string>>>({});
  const [problema, setProblema] = useState<ProblemaApi | null>(null);

  const redefinir = useMutation({
    mutationFn: (dados: { token: string; nova_senha: string }) =>
      executar(api.POST("/api/v1/auth/redefinicao", { body: dados })),
    onSuccess: () => {
      descartar();
      // a API revoga todas as sessões da conta ao redefinir a senha
      queryClient.setQueryData(CHAVE_SESSAO, null);
    },
    onError: (erro) => {
      const p = problemaDe(erro);
      if (p.codigo === "senha_fraca") {
        setErros({ senha: p.detalhe });
        document.getElementById(id("senha"))?.focus();
        return;
      }
      if (p.codigo === "token_invalido") descartar();
      const deCampo = errosPorCampo(p);
      setErros({ senha: deCampo.nova_senha });
      setProblema(p);
    },
  });

  if (redefinir.isSuccess) {
    return (
      <div className="space-y-6">
        <Alert variant="sucesso" titulo="Senha redefinida">
          A sua nova senha já está valendo. Entre novamente para continuar.
        </Alert>
        <Link href={ROTAS.entrar} className={buttonVariants({ variant: "primary", size: "lg" })}>
          Ir para entrar
        </Link>
      </div>
    );
  }

  if (token === undefined) return <EstadoCarregando mensagem="Validando o link…" />;
  if (problema?.codigo === "token_invalido") return <LinkInvalido detalhe={problema.detalhe} />;
  if (!token || !tokenPlausivel(token)) return <LinkInvalido />;
  const tokenValido = token;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (redefinir.isPending) return;
    const novos: Partial<Record<CampoRedefinir, string>> = {
      senha: validarNovaSenha(senha),
      confirmacao: validarConfirmacao(senha, confirmacao),
    };
    setErros(novos);
    setProblema(null);
    const primeiro = primeiroComErro(ORDEM, novos);
    if (primeiro) {
      document.getElementById(id(primeiro))?.focus();
      return;
    }
    redefinir.mutate({ token: tokenValido, nova_senha: senha });
  }

  return (
    <div className="space-y-6">
      <AlertaProblema problema={problema} />
      <form noValidate onSubmit={enviar} className="space-y-5">
        <PasswordField
          id={id("senha")}
          name="nova-senha"
          rotulo="Nova senha"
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
          rotulo="Confirme a nova senha"
          autoComplete="new-password"
          maxLength={SENHA_MAX}
          required
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
          erro={erros.confirmacao}
        />
        <Button type="submit" size="lg" className="w-full" carregando={redefinir.isPending}>
          {redefinir.isPending ? "Salvando…" : "Redefinir senha"}
        </Button>
      </form>
    </div>
  );
}
