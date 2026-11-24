"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button, type ButtonProps } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { problemaDe } from "@/lib/api";
import { ROTAS } from "@/lib/auth";
import { useSair } from "@/lib/session";

interface BotaoSairProps extends Pick<ButtonProps, "variant" | "size" | "className"> {
  rotulo?: string;
  /** Executado após encerrar a sessão, antes de navegar (ex.: guardar convite pendente). */
  antesDeNavegar?: () => void;
  destino?: string;
}

/** Encerra a sessão (POST /auth/logout com CSRF) e leva para a tela de entrada. */
export function BotaoSair({
  rotulo = "Sair",
  variant = "secondary",
  size,
  className,
  antesDeNavegar,
  destino = ROTAS.entrar,
}: BotaoSairProps) {
  const router = useRouter();
  const sair = useSair();
  return (
    <div className="inline-flex flex-col gap-1">
      <Button
        variant={variant}
        size={size}
        className={className}
        carregando={sair.isPending}
        onClick={async () => {
          // mutateAsync: conclui mesmo se este botão desmontar quando a sessão vira null
          try {
            await sair.mutateAsync();
          } catch {
            return; // erro exibido abaixo
          }
          antesDeNavegar?.();
          router.replace(destino);
        }}
      >
        {variant === "link" ? null : <LogOut aria-hidden="true" />}
        {sair.isPending ? "Saindo…" : rotulo}
      </Button>
      {sair.isError ? (
        <FieldError role="alert">{problemaDe(sair.error).detalhe}</FieldError>
      ) : null}
    </div>
  );
}
