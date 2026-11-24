"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Download, LoaderCircle } from "lucide-react";
import { useState, type MouseEvent, type ReactNode } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { buttonVariants } from "@/components/ui/button";
import { extrairProblema, type ProblemaApi } from "@/lib/api";
import { CHAVE_SESSAO } from "@/lib/session";
import { cn } from "@/lib/utils";

/**
 * Download autenticado de um arquivo gerado/guardado pela API (mesma origem, cookie HttpOnly).
 * O link funciona sem JavaScript; com JavaScript, o download é feito por fetch para exibir na
 * tela os erros da API (ex.: 404, integridade não confirmada) em vez de navegar para um JSON.
 * Mesmo padrão da exportação CSV do radar.
 */
export function BaixarArquivo({
  href,
  nome,
  aceitar = "*/*",
  rotulo,
  rotuloAcessivel,
  variante = "secondary",
  tamanho = "md",
  className,
  testId,
  aoFalhar,
  ocultarProblema,
}: {
  href: string;
  /** Nome sugerido para o arquivo salvo. */
  nome: string;
  aceitar?: string;
  rotulo: ReactNode;
  /** Nome acessível quando o rótulo visível é ambíguo (ex.: "Baixar" em uma tabela). */
  rotuloAcessivel?: string;
  variante?: "primary" | "secondary" | "ghost";
  tamanho?: "sm" | "md";
  className?: string;
  testId?: string;
  /** Recebe o problema da API (ex.: 413 `exportacao_grande`) para quem chama oferecer outra saída. */
  aoFalhar?: (problema: ProblemaApi) => void;
  /** Não exibe o alerta padrão (quem chama trata o problema recebido em `aoFalhar`). */
  ocultarProblema?: (problema: ProblemaApi) => boolean;
}) {
  const queryClient = useQueryClient();
  const [baixando, setBaixando] = useState(false);
  const [problema, setProblema] = useState<ProblemaApi | null>(null);

  async function baixar(evento: MouseEvent<HTMLAnchorElement>) {
    evento.preventDefault();
    if (baixando) return;
    setBaixando(true);
    setProblema(null);
    try {
      const resposta = await fetch(href, { credentials: "include", headers: { Accept: aceitar } });
      if (!resposta.ok) {
        let corpo: unknown;
        try {
          corpo = await resposta.json();
        } catch {
          corpo = undefined;
        }
        if (resposta.status === 401) queryClient.setQueryData(CHAVE_SESSAO, null);
        const problemaApi = extrairProblema(corpo, resposta);
        setProblema(problemaApi);
        aoFalhar?.(problemaApi);
        return;
      }
      const arquivo = await resposta.blob();
      const url = URL.createObjectURL(arquivo);
      const link = document.createElement("a");
      link.href = url;
      link.download = nome;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch {
      setProblema(extrairProblema(undefined));
    } finally {
      setBaixando(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-2">
      <a
        href={href}
        download={nome}
        onClick={baixar}
        aria-busy={baixando || undefined}
        aria-label={rotuloAcessivel}
        data-testid={testId}
        className={cn(
          buttonVariants({ variant: variante, size: tamanho }),
          baixando && "cursor-progress",
          className,
        )}
      >
        {baixando ? (
          <LoaderCircle className="animate-spin" aria-hidden="true" />
        ) : (
          <Download aria-hidden="true" />
        )}
        {rotulo}
      </a>
      {problema && !(ocultarProblema && ocultarProblema(problema)) ? (
        <AlertaProblema problema={problema} className="max-w-md" />
      ) : null}
    </span>
  );
}
