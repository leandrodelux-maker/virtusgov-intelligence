"use client";

import { BellOff } from "lucide-react";
import Link from "next/link";

import { AlertaProblema, EstadoCarregando } from "@/components/auth/estados";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { problemaDe } from "@/lib/api";
import { useDescadastrar } from "@/lib/alertas";
import { ROTAS } from "@/lib/auth";
import { useTokenDoFragmento } from "@/lib/fragmento";

/** Formato do contrato (DescadastroIn.token): 64 caracteres hexadecimais. */
export function tokenDescadastroValido(token: string): boolean {
  return /^[0-9a-f]{64}$/.test(token);
}

function LinkInvalido({ detalhe }: { detalhe?: string }) {
  return (
    <div className="space-y-6">
      <Alert variant="erro" titulo="Link de descadastro inválido">
        {detalhe ??
          "O link está incompleto ou foi alterado. Abra novamente o link recebido no e-mail do alerta."}
      </Alert>
      <p className="text-sm leading-6 text-muted-foreground">
        Se você tem acesso ao VirtusGov, também pode pausar ou excluir a assinatura na página de
        alertas, depois de entrar.
      </p>
      <Link href={ROTAS.entrar} className={buttonVariants({ variant: "secondary" })}>
        Entrar no VirtusGov
      </Link>
    </div>
  );
}

/**
 * Descadastro pelo link do e-mail (POST /api/v1/alertas/descadastrar, sem login). O token chega
 * no FRAGMENTO (#token=…), que o navegador não envia ao servidor nem a terceiros; é lido uma vez,
 * mantido só em memória, removido da barra de endereço e enviado apenas no corpo da requisição.
 * A confirmação é explícita (um clique), para que pré-visualizações automáticas do link não
 * cancelem a assinatura.
 */
export function FormularioDescadastro() {
  const { token, descartar } = useTokenDoFragmento();
  const descadastrar = useDescadastrar();
  const problema = descadastrar.isError ? problemaDe(descadastrar.error) : null;

  if (descadastrar.isSuccess) {
    return (
      <div className="space-y-6">
        <Alert variant="sucesso" titulo="Descadastro concluído">
          {descadastrar.data.mensagem}
        </Alert>
        <p className="text-sm leading-6 text-muted-foreground">
          Para voltar a receber, crie uma nova assinatura na página de alertas do VirtusGov.
        </p>
      </div>
    );
  }

  if (token === undefined) return <EstadoCarregando mensagem="Lendo o link…" />;
  if (problema?.status === 404) return <LinkInvalido detalhe={`${problema.detalhe} O link pode ter sido alterado ou a assinatura já foi excluída.`} />;
  if (!token || !tokenDescadastroValido(token)) return <LinkInvalido />;
  const tokenValido = token;

  return (
    <div className="space-y-6">
      <p className="text-sm leading-6">
        Ao confirmar, você deixa de receber os alertas <strong>desta assinatura</strong>. As demais
        assinaturas e o seu acesso ao VirtusGov não são alterados.
      </p>
      <AlertaProblema problema={problema} />
      <Button
        size="lg"
        className="w-full"
        carregando={descadastrar.isPending}
        onClick={() =>
          descadastrar.mutate(tokenValido, {
            onSuccess: descartar,
            onError: (erro) => {
              if (problemaDe(erro).status === 404) descartar();
            },
          })
        }
      >
        {descadastrar.isPending ? null : <BellOff aria-hidden="true" />}
        {descadastrar.isPending ? "Descadastrando…" : "Confirmar descadastro"}
      </Button>
    </div>
  );
}
