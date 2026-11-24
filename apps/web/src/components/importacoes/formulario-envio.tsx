"use client";

import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Campo } from "@/components/ui/text-field";
import { problemaDe } from "@/lib/api";
import type { Integracao } from "@/lib/consultas";
import { formatarBytes } from "@/lib/formatacao";
import { urlLote, useEnviarLote } from "@/lib/importacoes";
import { LIMITE_CSV_BYTES, MODELOS_IMPORTACAO, validarArquivoCsv } from "@/lib/modelos-importacao";

type CampoEnvio = "modelo" | "fonte" | "arquivo";

/**
 * Envio de CSV oficial como corpo binário `text/csv` (POST /api/v1/importacoes?modelo&fonte&nome),
 * com progresso. O arquivo vai para a área de preparação: o próximo passo é mapear as colunas.
 */
export function FormularioEnvioImportacao({ fontes }: { fontes: Integracao[] | undefined }) {
  const router = useRouter();
  const enviar = useEnviarLote();
  const [modelo, setModelo] = useState("");
  const [fonte, setFonte] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erros, setErros] = useState<Partial<Record<CampoEnvio, string>>>({});
  const [progresso, setProgresso] = useState<number | null>(null);

  const especificacao = MODELOS_IMPORTACAO.find((m) => m.valor === modelo);
  const nomeFonte = (codigo: string) => fontes?.find((f) => f.codigo === codigo)?.nome ?? codigo;

  function escolherArquivo(lista: FileList | null) {
    const escolhido = lista?.[0] ?? null;
    setArquivo(escolhido);
    enviar.reset();
    setErros((atuais) => ({ ...atuais, arquivo: escolhido ? validarArquivoCsv(escolhido) : undefined }));
  }

  function submeter(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const novos: Partial<Record<CampoEnvio, string>> = {};
    if (!especificacao) novos.modelo = "Escolha o modelo do arquivo.";
    if (!fonte || !especificacao?.fontes.includes(fonte)) novos.fonte = "Escolha a fonte oficial do arquivo.";
    novos.arquivo = validarArquivoCsv(arquivo);
    setErros(novos);
    const primeiro = (["modelo", "fonte", "arquivo"] as const).find((c) => novos[c]);
    if (primeiro || !arquivo || !especificacao) {
      if (primeiro) document.getElementById(`importacao-${primeiro}`)?.focus();
      return;
    }
    setProgresso(0);
    enviar.mutate(
      { modelo: especificacao.valor, fonte, arquivo, aoProgresso: setProgresso },
      {
        onSuccess: (lote) => router.push(urlLote(lote.id)),
        onSettled: () => setProgresso(null),
      },
    );
  }

  const percentual = progresso === null ? null : Math.round(progresso * 100);

  return (
    <form noValidate onSubmit={submeter} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo
          id="importacao-modelo"
          rotulo="Modelo do arquivo"
          erro={erros.modelo}
          descricao={especificacao?.descricao ?? "Define os campos de destino e as regras de validação."}
        >
          {(controle) => (
            <Select
              {...controle}
              name="modelo"
              value={modelo}
              disabled={enviar.isPending}
              onChange={(e) => {
                setModelo(e.target.value);
                setFonte("");
                setErros((atuais) => ({ ...atuais, modelo: undefined, fonte: undefined }));
              }}
            >
              <option value="">Escolha o modelo</option>
              {MODELOS_IMPORTACAO.map((m) => (
                <option key={m.valor} value={m.valor}>
                  {m.rotulo}
                </option>
              ))}
            </Select>
          )}
        </Campo>
        <Campo
          id="importacao-fonte"
          rotulo="Fonte oficial"
          erro={erros.fonte}
          descricao="Fontes permitidas para o modelo escolhido (catálogo de integrações)."
        >
          {(controle) => (
            <Select
              {...controle}
              name="fonte"
              value={fonte}
              disabled={!especificacao || enviar.isPending}
              onChange={(e) => {
                setFonte(e.target.value);
                setErros((atuais) => ({ ...atuais, fonte: undefined }));
              }}
            >
              <option value="">{especificacao ? "Escolha a fonte" : "Escolha antes o modelo"}</option>
              {especificacao?.fontes.map((codigo) => (
                <option key={codigo} value={codigo}>
                  {nomeFonte(codigo)}
                </option>
              ))}
            </Select>
          )}
        </Campo>
      </div>
      <Campo
        id="importacao-arquivo"
        rotulo="Arquivo CSV"
        erro={erros.arquivo}
        descricao={`CSV de texto (UTF-8 ou Windows-1252), com cabeçalho; até ${LIMITE_CSV_BYTES / (1024 * 1024)} MB. O mesmo arquivo não pode ser enviado duas vezes para o mesmo modelo.`}
      >
        {(controle) => (
          <input
            {...controle}
            type="file"
            name="arquivo"
            accept=".csv,text/csv"
            disabled={enviar.isPending}
            onChange={(e) => escolherArquivo(e.target.files)}
            className="block w-full min-w-0 max-w-xl text-sm text-foreground file:mr-3 file:h-9 file:cursor-pointer file:rounded-md file:border file:border-input file:bg-surface file:px-3 file:text-sm file:font-medium file:text-foreground hover:file:bg-surface-muted disabled:opacity-60"
          />
        )}
      </Campo>
      {arquivo && !erros.arquivo ? (
        <p className="text-xs text-muted-foreground">
          Selecionado: <span className="break-all text-foreground">{arquivo.name}</span> (
          {formatarBytes(arquivo.size)})
        </p>
      ) : null}

      {enviar.isPending ? (
        <div className="max-w-xl space-y-1.5">
          <progress
            max={1}
            value={progresso ?? undefined}
            aria-label="Envio do arquivo CSV"
            className="h-2 w-full overflow-hidden rounded-full bg-surface-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-surface-muted [&::-webkit-progress-value]:bg-primary"
          />
          <p role="status" className="text-xs text-muted-foreground">
            {percentual === null || percentual >= 100
              ? "Enviando e lendo o arquivo no servidor…"
              : `Enviando… ${percentual}%`}
          </p>
        </div>
      ) : null}

      <AlertaProblema problema={enviar.isError ? problemaDe(enviar.error) : null} />

      <Button type="submit" carregando={enviar.isPending}>
        {enviar.isPending ? null : <Upload aria-hidden="true" />}
        {enviar.isPending ? "Enviando…" : "Enviar para a área de preparação"}
      </Button>
    </form>
  );
}
