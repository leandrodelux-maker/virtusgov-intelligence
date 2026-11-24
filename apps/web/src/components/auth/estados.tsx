"use client";

import { LoaderCircle } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { descreverEspera, problemaDe, type ProblemaApi } from "@/lib/api";

export function EstadoCarregando({ mensagem = "Verificando a sua sessão…" }: { mensagem?: string }) {
  return (
    <div role="status" className="flex items-center gap-3 py-10 text-sm text-muted-foreground">
      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      {mensagem}
    </div>
  );
}

/** Erro ao consultar a sessão (rede ou servidor), com ação de nova tentativa. */
export function ErroDeSessao({
  erro,
  aoTentarNovamente,
  tentando,
}: {
  erro: unknown;
  aoTentarNovamente: () => void;
  tentando: boolean;
}) {
  return (
    <div className="space-y-4">
      <AlertaProblema problema={problemaDe(erro)} />
      <Button variant="secondary" onClick={aoTentarNovamente} carregando={tentando}>
        {tentando ? "Tentando novamente…" : "Tentar novamente"}
      </Button>
    </div>
  );
}

/** Exibe um ProblemaApi com o tom adequado (limite de tentativas, indisponibilidade, erro). */
export function AlertaProblema({
  problema,
  className,
}: {
  problema: ProblemaApi | null | undefined;
  className?: string;
}) {
  if (!problema) return null;
  if (problema.status === 429) {
    return (
      <Alert variant="aviso" role="alert" titulo="Muitas tentativas" className={className}>
        {problema.aguardarSegundos
          ? `Por segurança, novas tentativas estão temporariamente bloqueadas. Aguarde ${descreverEspera(problema.aguardarSegundos)} e tente novamente.`
          : problema.detalhe}
      </Alert>
    );
  }
  const indisponivel = problema.status === 0 || problema.status >= 500;
  return (
    <Alert
      variant="erro"
      titulo={indisponivel ? "Serviço indisponível" : undefined}
      className={className}
    >
      {problema.detalhe}
    </Alert>
  );
}
