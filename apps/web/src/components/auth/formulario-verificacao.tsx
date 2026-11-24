"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { problemaDe, type ProblemaApi } from "@/lib/api";
import { regraVerificacao, validarCodigo } from "@/lib/auth";
import { useGuarda, useVerificarMfa } from "@/lib/session";

import { BotaoSair } from "./botao-sair";
import { CampoCodigo } from "./campo-codigo";
import { AlertaProblema, ErroDeSessao, EstadoCarregando } from "./estados";

const ID_CODIGO = "verificacao-codigo";

export function FormularioVerificacao() {
  // Sem sessão → /entrar; já verificada → próxima etapa (o sucesso abaixo cai aqui também).
  const guarda = useGuarda(regraVerificacao);
  const verificar = useVerificarMfa();
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const [problema, setProblema] = useState<ProblemaApi | null>(null);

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
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Conta: <span className="font-medium text-foreground">{guarda.sessao.usuario.email}</span>
      </p>
      <AlertaProblema problema={problema} />
      <form noValidate onSubmit={enviar} className="space-y-5">
        <CampoCodigo id={ID_CODIGO} valor={codigo} aoMudar={setCodigo} erro={erro} />
        <Button type="submit" size="lg" className="w-full" carregando={verificar.isPending}>
          {verificar.isPending ? "Verificando…" : "Verificar e continuar"}
        </Button>
      </form>
      <div className="space-y-3 border-t pt-5 text-sm">
        <p className="leading-6 text-muted-foreground">
          Sem acesso ao aplicativo autenticador? Procure o administrador da plataforma para
          redefinir a verificação em duas etapas da sua conta.
        </p>
        <BotaoSair variant="link" rotulo="Entrar com outra conta" />
      </div>
    </div>
  );
}
