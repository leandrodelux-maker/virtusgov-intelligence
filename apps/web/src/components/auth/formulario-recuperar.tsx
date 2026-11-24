"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import { api, errosPorCampo, executar, problemaDe } from "@/lib/api";
import { ROTAS, validarEmail } from "@/lib/auth";

import { AlertaProblema } from "./estados";

const ID_EMAIL = "recuperar-email";

export function FormularioRecuperar() {
  const [email, setEmail] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const solicitar = useMutation({
    mutationFn: (valor: string) =>
      executar(api.POST("/api/v1/auth/recuperacao", { body: { email: valor } })),
    onError: (e) => setErro(errosPorCampo(problemaDe(e)).email),
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (solicitar.isPending) return;
    const invalido = validarEmail(email);
    setErro(invalido);
    if (invalido) {
      document.getElementById(ID_EMAIL)?.focus();
      return;
    }
    solicitar.mutate(email.trim());
  }

  if (solicitar.isSuccess) {
    // Mensagem neutra da API (202): não revela se o e-mail está cadastrado.
    return (
      <div className="space-y-6">
        <Alert variant="sucesso" titulo="Solicitação registrada">
          {solicitar.data.mensagem}
        </Alert>
        <p className="text-sm leading-6 text-muted-foreground">
          O link de redefinição vale por tempo limitado. Verifique também a caixa de spam. Se não
          receber a mensagem, procure o administrador da sua organização.
        </p>
        <Link href={ROTAS.entrar} className={buttonVariants({ variant: "secondary", size: "lg" })}>
          Voltar para entrar
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AlertaProblema problema={solicitar.isError ? problemaDe(solicitar.error) : null} />
      <form noValidate onSubmit={enviar} className="space-y-5">
        <TextField
          id={ID_EMAIL}
          name="email"
          rotulo="E-mail"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          erro={erro}
        />
        <Button type="submit" size="lg" className="w-full" carregando={solicitar.isPending}>
          {solicitar.isPending ? "Enviando…" : "Enviar instruções"}
        </Button>
      </form>
      <div className="border-t pt-5 text-sm">
        <Link
          href={ROTAS.entrar}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Voltar para entrar
        </Link>
      </div>
    </div>
  );
}
