"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import { problemaDe, type ProblemaApi } from "@/lib/api";
import { regraVerificacao, validarCodigo } from "@/lib/auth";
import { validarCodigoRecuperacao } from "@/lib/recuperacao-mfa";
import { useRecuperarComCodigo } from "@/lib/seguranca-conta";
import { useGuarda, useVerificarMfa } from "@/lib/session";

import { BotaoSair } from "./botao-sair";
import { CampoCodigo } from "./campo-codigo";
import { AlertaProblema, ErroDeSessao, EstadoCarregando } from "./estados";

const ID_CODIGO = "verificacao-codigo";
const ID_RECUPERACAO = "verificacao-recuperacao";

type Modo = "aplicativo" | "recuperacao";

export function FormularioVerificacao() {
  // Sem sessão → /entrar; já verificada → próxima etapa (o sucesso abaixo cai aqui também).
  const guarda = useGuarda(regraVerificacao);
  const [modo, setModo] = useState<Modo>("aplicativo");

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

  function trocar(novo: Modo) {
    setModo(novo);
    // o campo do novo modo recebe o foco depois de montado
    window.setTimeout(() => document.getElementById(novo === "aplicativo" ? ID_CODIGO : ID_RECUPERACAO)?.focus(), 0);
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Conta: <span className="font-medium text-foreground">{guarda.sessao.usuario.email}</span>
      </p>
      {modo === "aplicativo" ? <CodigoDoAplicativo /> : <CodigoDeRecuperacao />}
      <div className="space-y-3 border-t pt-5 text-sm">
        {modo === "aplicativo" ? (
          <>
            <p className="leading-6 text-muted-foreground">
              Sem acesso ao aplicativo autenticador? Use um dos códigos de recuperação que você guardou ao ativar
              a verificação. Sem códigos, procure o administrador da plataforma para redefinir a verificação em
              duas etapas da sua conta.
            </p>
            <Button variant="link" onClick={() => trocar("recuperacao")}>
              Usar código de recuperação
            </Button>
          </>
        ) : (
          <>
            <p className="leading-6 text-muted-foreground">
              Cada código de recuperação funciona uma única vez. Depois de entrar, confira quantos restam em
              Segurança da conta e gere novos, se necessário.
            </p>
            <Button variant="link" onClick={() => trocar("aplicativo")}>
              Usar o código do aplicativo autenticador
            </Button>
          </>
        )}
        <div>
          <BotaoSair variant="link" rotulo="Entrar com outra conta" />
        </div>
      </div>
    </div>
  );
}

function CodigoDoAplicativo() {
  const verificar = useVerificarMfa();
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const [problema, setProblema] = useState<ProblemaApi | null>(null);

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (verificar.isPending) return;
    const invalido = validarCodigo(codigo);
    setErro(invalido);
    setProblema(null);
    if (invalido) {
      document.getElementById(ID_CODIGO)?.focus();
      return;
    }
    verificar.mutate(codigo, {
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
    <>
      <AlertaProblema problema={problema} />
      <form noValidate onSubmit={enviar} className="space-y-5">
        <CampoCodigo id={ID_CODIGO} valor={codigo} aoMudar={setCodigo} erro={erro} />
        <Button type="submit" size="lg" className="w-full" carregando={verificar.isPending}>
          {verificar.isPending ? "Verificando…" : "Verificar e continuar"}
        </Button>
      </form>
    </>
  );
}

function CodigoDeRecuperacao() {
  const recuperar = useRecuperarComCodigo();
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const [problema, setProblema] = useState<ProblemaApi | null>(null);

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (recuperar.isPending) return;
    const resultado = validarCodigoRecuperacao(codigo);
    setErro(resultado.erro);
    setProblema(null);
    if (!resultado.codigo) {
      document.getElementById(ID_RECUPERACAO)?.focus();
      return;
    }
    recuperar.mutate(resultado.codigo, {
      onError: (e) => {
        const p = problemaDe(e);
        if (p.codigo === "codigo_invalido") {
          setErro(p.detalhe);
          document.getElementById(ID_RECUPERACAO)?.focus();
          return;
        }
        setProblema(p);
      },
    });
  }

  return (
    <>
      <AlertaProblema problema={problema} />
      <form noValidate onSubmit={enviar} className="space-y-5">
        <TextField
          id={ID_RECUPERACAO}
          name="codigo_recuperacao"
          rotulo="Código de recuperação"
          descricao="Um dos 10 códigos no formato XXXXX-XXXXX. Maiúsculas, minúsculas e hífen são indiferentes."
          type="text"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={16}
          required
          value={codigo}
          erro={erro}
          onChange={(e) => {
            setCodigo(e.target.value.toUpperCase());
            if (erro) setErro(undefined);
          }}
          classeDoControle="max-w-64 font-mono text-base tracking-[0.15em] md:text-base"
        />
        <Button type="submit" size="lg" className="w-full" carregando={recuperar.isPending}>
          {recuperar.isPending ? "Verificando…" : "Entrar com o código de recuperação"}
        </Button>
      </form>
    </>
  );
}
