"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Download, LoaderCircle } from "lucide-react";
import { useState, type MouseEvent } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { buttonVariants } from "@/components/ui/button";
import { extrairProblema, type ProblemaApi } from "@/lib/api";
import { urlExportacao, type FiltrosEmendas } from "@/lib/filtros-emendas";
import { CHAVE_SESSAO } from "@/lib/session";
import { cn } from "@/lib/utils";

const NOME_PADRAO = "radar-emendas.csv";

function nomeDoArquivo(resposta: Response): string {
  const disposicao = resposta.headers.get("Content-Disposition") ?? "";
  const nome = /filename="?([^";]+)"?/i.exec(disposicao)?.[1];
  return nome && /^[\w.-]+\.csv$/.test(nome) ? nome : NOME_PADRAO;
}

/**
 * Exportação CSV do radar (GET /api/v1/emendas/exportar com os mesmos filtros da tela). O CSV
 * é gerado pela API com proteção contra fórmulas. O link funciona sem JavaScript; com
 * JavaScript, o download é feito por fetch para exibir na tela os erros da API (ex.: limite).
 */
export function ExportarCsv({ filtros }: { filtros: FiltrosEmendas }) {
  const queryClient = useQueryClient();
  const [baixando, setBaixando] = useState(false);
  const [problema, setProblema] = useState<ProblemaApi | null>(null);
  const href = urlExportacao(filtros);

  async function baixar(evento: MouseEvent<HTMLAnchorElement>) {
    evento.preventDefault();
    if (baixando) return;
    setBaixando(true);
    setProblema(null);
    try {
      const resposta = await fetch(href, {
        credentials: "include",
        headers: { Accept: "text/csv" },
      });
      if (!resposta.ok) {
        let corpo: unknown;
        try {
          corpo = await resposta.json();
        } catch {
          corpo = undefined;
        }
        if (resposta.status === 401) queryClient.setQueryData(CHAVE_SESSAO, null);
        setProblema(extrairProblema(corpo, resposta));
        return;
      }
      const arquivo = await resposta.blob();
      const url = URL.createObjectURL(arquivo);
      const link = document.createElement("a");
      link.href = url;
      link.download = nomeDoArquivo(resposta);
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
    <div className="flex flex-col items-start gap-2 lg:items-end">
      <a
        href={href}
        download={NOME_PADRAO}
        onClick={baixar}
        aria-busy={baixando || undefined}
        data-testid="exportar-csv"
        className={cn(buttonVariants({ variant: "secondary" }), baixando && "cursor-progress")}
      >
        {baixando ? (
          <LoaderCircle className="animate-spin" aria-hidden="true" />
        ) : (
          <Download aria-hidden="true" />
        )}
        {baixando ? "Gerando CSV…" : "Exportar CSV"}
      </a>
      {problema ? <AlertaProblema problema={problema} className="max-w-md" /> : null}
    </div>
  );
}
