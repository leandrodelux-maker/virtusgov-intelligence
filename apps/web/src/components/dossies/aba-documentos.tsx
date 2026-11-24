"use client";

import { Check, Copy, FilePlus2, FileText, FileUp, Trash2, Upload } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { BaixarArquivo } from "@/components/dados/baixar-arquivo";
import { EstadoVazio } from "@/components/dados/estados";
import { Secao } from "@/components/shell/cabecalho-pagina";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogoConfirmacao } from "@/components/ui/dialogo-confirmacao";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { Campo } from "@/components/ui/text-field";
import { Textarea } from "@/components/ui/textarea";
import { errosPorCampo, problemaDe, type ProblemaApi } from "@/lib/api";
import {
  DESCRICAO_TIPOS_ACEITOS,
  EXTENSOES_ACEITAS,
  LIMITE_ARQUIVO_BYTES,
  MOTIVO_EXCLUSAO_MAX,
  MOTIVO_EXCLUSAO_MIN,
  rotuloMime,
  rotuloTipoDocumento,
  TIPOS_DOCUMENTO,
  urlArquivoVersao,
  useCriarDocumento,
  useEnviarVersao,
  useExcluirDocumento,
  validarArquivo,
  type DocumentoDossie,
  type ExclusaoDocumento,
  type TipoDocumento,
  type VersaoDocumento,
} from "@/lib/dossies";
import { abreviarHash, formatarBytes, formatarData, formatarInstante } from "@/lib/formatacao";

const classeCaixa = "rounded-md border bg-surface p-4 sm:p-5";

export function AbaDocumentos({
  dossieId,
  documentos,
  editar,
}: {
  dossieId: string;
  documentos: DocumentoDossie[];
  editar: boolean;
}) {
  const [excluido, setExcluido] = useState<{ titulo: string; resultado: ExclusaoDocumento } | null>(null);
  // o cartão excluído (onde estava o foco) desmonta: o foco vai para o aviso com a data de expurgo
  const avisoExclusao = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (excluido) avisoExclusao.current?.focus();
  }, [excluido]);
  return (
    <div className="space-y-8">
      {editar ? <FormularioDocumento dossieId={dossieId} /> : null}
      <Secao
        id="documentos-lista-titulo"
        titulo="Documentos do dossiê"
        descricao="Cada envio cria uma nova versão; as anteriores são preservadas, com hash SHA-256 calculado pelo servidor. Arquivos privados: o download é autorizado e registrado em auditoria."
      >
        {excluido ? (
          <div ref={avisoExclusao} tabIndex={-1} className="scroll-mt-20 rounded-md">
          <Alert variant="sucesso" titulo={`Documento “${excluido.titulo}” excluído`}>
            Excluído em{" "}
            <time dateTime={excluido.resultado.excluido_em}>{formatarInstante(excluido.resultado.excluido_em)}</time>{" "}
            (horário de Brasília). Os arquivos ficam guardados e só podem ser apagados a partir de{" "}
            <time dateTime={excluido.resultado.expurgo_a_partir_de}>
              {formatarData(excluido.resultado.expurgo_a_partir_de)}
            </time>
            , depois da carência de 30 dias e do fim da retenção. A exclusão fica registrada na auditoria.
          </Alert>
          </div>
        ) : null}
        {documentos.length === 0 ? (
          <EstadoVazio icone={FileText} titulo="Nenhum documento registrado">
            <p>
              Registre a proposta, o plano de trabalho, pareceres, portarias, extratos bancários e
              comprovantes do recurso.
              {editar ? " Use o formulário acima." : ""}
            </p>
          </EstadoVazio>
        ) : (
          <ul className="space-y-4">
            {documentos.map((documento) => (
              <li key={documento.id}>
                <CartaoDocumento
                  dossieId={dossieId}
                  documento={documento}
                  editar={editar}
                  aoExcluir={(resultado) => setExcluido({ titulo: documento.titulo, resultado })}
                />
              </li>
            ))}
          </ul>
        )}
      </Secao>
    </div>
  );
}

// ------------------------------------------------------------------ registrar documento

type CamposDocumento = "tipo" | "titulo" | "retencao_ate";

function FormularioDocumento({ dossieId }: { dossieId: string }) {
  const criar = useCriarDocumento(dossieId);
  const formulario = useRef<HTMLFormElement>(null);
  const [tipo, setTipo] = useState<TipoDocumento | "">("");
  const [titulo, setTitulo] = useState("");
  const [retencao, setRetencao] = useState("");
  const [erros, setErros] = useState<Partial<Record<CamposDocumento, string>>>({});
  const [registrado, setRegistrado] = useState<string | null>(null);

  const apiErros = criar.isError ? errosPorCampo(problemaDe(criar.error)) : {};
  const erro = (campo: CamposDocumento) => erros[campo] ?? apiErros[campo];

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setRegistrado(null);
    const novos: Partial<Record<CamposDocumento, string>> = {};
    const tituloLimpo = titulo.trim();
    if (!tipo) novos.tipo = "Selecione o tipo de documento.";
    if (tituloLimpo.length < 2) novos.titulo = "Informe um título com ao menos 2 caracteres.";
    else if (tituloLimpo.length > 200) novos.titulo = "Use no máximo 200 caracteres.";
    if (retencao && !/^\d{4}-\d{2}-\d{2}$/.test(retencao)) novos.retencao_ate = "Data inválida.";
    setErros(novos);
    const primeiro = (["tipo", "titulo", "retencao_ate"] as const).find((c) => novos[c]);
    if (primeiro || !tipo) {
      formulario.current?.querySelector<HTMLElement>(`[name="${primeiro ?? "tipo"}"]`)?.focus();
      return;
    }
    criar.mutate(
      { tipo, titulo: tituloLimpo, retencao_ate: retencao || null },
      {
        onSuccess: (documento) => {
          setRegistrado(documento.titulo);
          setTitulo("");
          setRetencao("");
          setTipo("");
        },
      },
    );
  }

  return (
    <section aria-labelledby="documento-novo-titulo" className={classeCaixa}>
      <h2 id="documento-novo-titulo" className="flex items-center gap-2 text-base font-semibold">
        <FilePlus2 className="size-4 text-muted-foreground" aria-hidden="true" />
        Registrar documento
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Registre o documento e, em seguida, envie o arquivo da versão 1 no cartão do documento.
      </p>
      <form ref={formulario} noValidate onSubmit={enviar} className="mt-4 space-y-4">
        <div className="grid gap-4 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_minmax(0,12rem)]">
          <Campo id="documento-tipo" rotulo="Tipo de documento" erro={erro("tipo")}>
            {(controle) => (
              <Select
                {...controle}
                name="tipo"
                value={tipo}
                onChange={(e) => {
                  setTipo(e.target.value as TipoDocumento | "");
                  setErros((a) => ({ ...a, tipo: undefined }));
                }}
              >
                <option value="">Selecione…</option>
                {TIPOS_DOCUMENTO.map((opcao) => (
                  <option key={opcao.valor} value={opcao.valor}>
                    {opcao.rotulo}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
          <Campo id="documento-titulo" rotulo="Título do documento" erro={erro("titulo")}>
            {(controle) => (
              <Input
                {...controle}
                name="titulo"
                value={titulo}
                maxLength={200}
                autoComplete="off"
                placeholder="Ex.: Plano de trabalho aprovado"
                onChange={(e) => {
                  setTitulo(e.target.value);
                  setErros((a) => ({ ...a, titulo: undefined }));
                }}
              />
            )}
          </Campo>
          <Campo
            id="documento-retencao"
            rotulo="Reter até (opcional)"
            erro={erro("retencao_ate")}
            descricao="Prazo da política de retenção."
          >
            {(controle) => (
              <Input
                {...controle}
                name="retencao_ate"
                type="date"
                value={retencao}
                onChange={(e) => setRetencao(e.target.value)}
              />
            )}
          </Campo>
        </div>
        <AlertaProblema problema={criar.isError ? problemaDe(criar.error) : null} />
        {registrado ? (
          <Alert variant="sucesso" titulo="Documento registrado">
            “{registrado}” foi registrado sem arquivo. Envie a versão 1 no cartão do documento.
          </Alert>
        ) : null}
        <Button type="submit" carregando={criar.isPending}>
          {criar.isPending ? "Registrando…" : "Registrar documento"}
        </Button>
      </form>
    </section>
  );
}

// ------------------------------------------------------------------ cartão do documento

function CartaoDocumento({
  dossieId,
  documento,
  editar,
  aoExcluir,
}: {
  dossieId: string;
  documento: DocumentoDossie;
  editar: boolean;
  aoExcluir: (resultado: ExclusaoDocumento) => void;
}) {
  const idTitulo = useId();
  const [excluindo, setExcluindo] = useState(false);
  const versoes = [...documento.versoes].sort((a, b) => b.versao - a.versao);
  return (
    <article aria-labelledby={idTitulo} className={classeCaixa}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h3 id={idTitulo} className="break-words text-sm font-semibold leading-5">
            {documento.titulo}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">{rotuloTipoDocumento(documento.tipo)}</Badge>
            {documento.versao_atual > 0 ? (
              <Badge variant="sucesso">
                <FileText aria-hidden="true" />
                Versão atual: {documento.versao_atual}
              </Badge>
            ) : (
              <Badge variant="aviso">
                <FileUp aria-hidden="true" />
                Sem arquivo enviado
              </Badge>
            )}
            <span className="text-xs text-muted-foreground">
              {documento.retencao_ate
                ? `Reter até ${formatarData(documento.retencao_ate)}`
                : "Retenção não informada"}
            </span>
          </div>
        </div>
      </header>

      {versoes.length > 0 ? (
        <TabelaVersoes
          dossieId={dossieId}
          documento={documento}
          versoes={versoes}
          className="mt-4"
        />
      ) : null}

      {editar ? <EnvioVersao dossieId={dossieId} documento={documento} /> : null}
      {editar ? (
        <div className="mt-4 border-t pt-3">
          <Button
            variant="ghost"
            size="sm"
            className="text-danger hover:bg-danger/10 hover:text-danger"
            aria-label={`Excluir documento “${documento.titulo}”`}
            onClick={() => setExcluindo(true)}
          >
            <Trash2 aria-hidden="true" />
            Excluir documento…
          </Button>
        </div>
      ) : null}
      {excluindo ? (
        <DialogoExcluirDocumento
          dossieId={dossieId}
          documento={documento}
          aoFechar={() => setExcluindo(false)}
          aoExcluir={aoExcluir}
        />
      ) : null}
    </article>
  );
}

/** Explica o 409 `documento_em_uso` (evidência do plano, da elegibilidade ou da execução). */
function problemaExclusao(erro: unknown): ProblemaApi {
  const problema = problemaDe(erro);
  if (problema.codigo === "documento_em_uso") {
    return {
      ...problema,
      detalhe: `${problema.detalhe} Troque a evidência na aba correspondente (plano de trabalho, elegibilidade ou execução) e tente de novo.`,
    };
  }
  return problema;
}

function DialogoExcluirDocumento({
  dossieId,
  documento,
  aoFechar,
  aoExcluir,
}: {
  dossieId: string;
  documento: DocumentoDossie;
  aoFechar: () => void;
  aoExcluir: (resultado: ExclusaoDocumento) => void;
}) {
  const excluir = useExcluirDocumento(dossieId);
  const idMotivo = useId();
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | undefined>();

  function confirmar() {
    const texto = motivo.trim();
    if (texto.length < MOTIVO_EXCLUSAO_MIN || texto.length > MOTIVO_EXCLUSAO_MAX) {
      setErro(`Informe o motivo da exclusão (${MOTIVO_EXCLUSAO_MIN} a ${MOTIVO_EXCLUSAO_MAX} caracteres).`);
      document.getElementById(idMotivo)?.focus();
      return;
    }
    // mutateAsync: o cartão (e este diálogo) desmonta quando o documento sai da lista, e o aviso
    // de sucesso fica com a lista, que continua montada
    excluir
      .mutateAsync({ documentoId: documento.id, motivo: texto })
      .then(aoExcluir)
      .catch(() => undefined); // erro exibido no diálogo (excluir.error)
  }

  return (
    <DialogoConfirmacao
      aberto
      aoFechar={aoFechar}
      titulo="Excluir documento"
      descricao={`“${documento.titulo}”`}
      rotuloConfirmar="Excluir documento"
      rotuloCarregando="Excluindo…"
      perigo
      focoNoCancelar={false}
      carregando={excluir.isPending}
      problema={excluir.isError ? problemaExclusao(excluir.error) : null}
      aoConfirmar={confirmar}
    >
      <p className="text-sm leading-6">
        O documento sai da lista do dossiê agora, mas a exclusão é lógica: os arquivos e as versões continuam
        guardados e só são apagados depois da carência de 30 dias <strong>e</strong> do fim da retenção
        {documento.retencao_ate ? ` (reter até ${formatarData(documento.retencao_ate)})` : ""}. A data a partir da
        qual o expurgo é possível aparece após a confirmação.
      </p>
      <p className="text-sm leading-6 text-muted-foreground">
        Documentos usados como evidência do plano de trabalho, da elegibilidade ou da execução não podem ser excluídos.
      </p>
      <Campo
        id={idMotivo}
        rotulo="Motivo da exclusão (obrigatório)"
        erro={erro}
        descricao={`${MOTIVO_EXCLUSAO_MIN} a ${MOTIVO_EXCLUSAO_MAX} caracteres; fica registrado na auditoria.`}
      >
        {(controle) => (
          <Textarea
            {...controle}
            data-foco-inicial
            rows={3}
            maxLength={MOTIVO_EXCLUSAO_MAX}
            value={motivo}
            onChange={(e) => {
              setMotivo(e.target.value);
              if (erro) setErro(undefined);
            }}
          />
        )}
      </Campo>
    </DialogoConfirmacao>
  );
}

function BotaoCopiarHash({ hash, versao }: { hash: string; versao: number }) {
  const [copiado, setCopiado] = useState<boolean | null>(null);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
    window.setTimeout(() => setCopiado(null), 2500);
  }
  return (
    <>
      <button
        type="button"
        onClick={copiar}
        className="inline-flex size-7 items-center justify-center rounded-sm text-muted-foreground hover:bg-surface-muted hover:text-foreground"
      >
        {copiado ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
        <span className="sr-only">Copiar SHA-256 completo da versão {versao}</span>
      </button>
      <span role="status" className="sr-only">
        {copiado === true ? "SHA-256 copiado." : null}
        {copiado === false ? "Não foi possível copiar o SHA-256." : null}
      </span>
    </>
  );
}

function TabelaVersoes({
  dossieId,
  documento,
  versoes,
  className,
}: {
  dossieId: string;
  documento: DocumentoDossie;
  versoes: VersaoDocumento[];
  className?: string;
}) {
  const colunas = useMemo(
    () => colunasVersoes(dossieId, documento),
    [dossieId, documento],
  );

  return (
    <TabelaDados
      className={className}
      colunas={colunas}
      dados={versoes}
      idDaLinha={(versao) => String(versao.versao)}
      legenda={`Versões de “${documento.titulo}”, da mais recente para a mais antiga. Hash SHA-256 abreviado (passe o cursor ou copie para ver o valor completo); horários de Brasília.`}
      rotuloRegiao={`Versões de ${documento.titulo} (role horizontalmente para ver todas as colunas)`}
    />
  );
}

const colunaVersao = criarColunas<VersaoDocumento>();

function colunasVersoes(dossieId: string, documento: DocumentoDossie): ColunasTabela<VersaoDocumento> {
  const coluna = colunaVersao;
  return [
    coluna.accessor("versao", {
      header: "Versão",
      meta: { cabecalhoDaLinha: true, classe: "w-20 whitespace-nowrap" },
      cell: (info) => (
        <span className="whitespace-nowrap">
          {info.getValue()}
          {info.getValue() === documento.versao_atual ? (
            <span className="ml-1.5 text-xs text-muted-foreground">(atual)</span>
          ) : null}
        </span>
      ),
    }),
    coluna.accessor("nome_original", {
      header: "Arquivo",
      meta: { classe: "min-w-40" },
      cell: (info) => <span className="break-all">{info.getValue()}</span>,
    }),
    coluna.accessor("tipo_mime", {
      header: "Tipo",
      cell: (info) => <abbr title={info.getValue()}>{rotuloMime(info.getValue())}</abbr>,
    }),
    coluna.accessor("tamanho_bytes", {
      header: "Tamanho",
      meta: { numerico: true },
      cell: (info) => formatarBytes(info.getValue()),
    }),
    coluna.accessor("sha256", {
      header: "SHA-256",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => (
        <span className="inline-flex items-center gap-1">
          <code title={info.getValue()} className="font-mono text-xs">
            {abreviarHash(info.getValue())}
          </code>
          <BotaoCopiarHash hash={info.getValue()} versao={info.row.original.versao} />
        </span>
      ),
    }),
    coluna.accessor("enviado_em", {
      header: "Enviado em",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => <time dateTime={info.getValue()}>{formatarInstante(info.getValue())}</time>,
    }),
    coluna.display({
      id: "baixar",
      header: "Download",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => {
        const versao = info.row.original;
        return (
          <BaixarArquivo
            href={urlArquivoVersao(dossieId, documento.id, versao.versao)}
            nome={versao.nome_original}
            rotulo="Baixar"
            rotuloAcessivel={`Baixar versão ${versao.versao} de “${documento.titulo}”`}
            variante="secondary"
            tamanho="sm"
          />
        );
      },
    }),
  ] as ColunasTabela<VersaoDocumento>;
}

// ------------------------------------------------------------------ envio de versão

function EnvioVersao({ dossieId, documento }: { dossieId: string; documento: DocumentoDossie }) {
  const enviar = useEnviarVersao(dossieId);
  const entrada = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState<string | undefined>();
  const [progresso, setProgresso] = useState<number | null>(null);
  const [enviada, setEnviada] = useState<VersaoDocumento | null>(null);
  const proxima = documento.versao_atual + 1;
  const idCampo = `arquivo-${documento.id}`;
  const idProgresso = `${idCampo}-progresso`;

  function escolher(lista: FileList | null) {
    const escolhido = lista?.[0] ?? null;
    setArquivo(escolhido);
    setEnviada(null);
    enviar.reset();
    setErro(escolhido ? validarArquivo(escolhido) : undefined);
  }

  function submeter(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const problema = validarArquivo(arquivo);
    setErro(problema);
    if (problema || !arquivo) {
      entrada.current?.focus();
      return;
    }
    setProgresso(0);
    enviar.mutate(
      { documentoId: documento.id, arquivo, aoProgresso: setProgresso },
      {
        onSuccess: (versao) => {
          setEnviada(versao);
          setArquivo(null);
          if (entrada.current) entrada.current.value = "";
        },
        onSettled: () => setProgresso(null),
      },
    );
  }

  const percentual = progresso === null ? null : Math.round(progresso * 100);

  return (
    <form noValidate onSubmit={submeter} className="mt-4 space-y-3 border-t pt-4">
      <Campo
        id={idCampo}
        rotulo={`Arquivo da versão ${proxima}`}
        erro={erro}
        descricao={`${DESCRICAO_TIPOS_ACEITOS}; até ${LIMITE_ARQUIVO_BYTES / (1024 * 1024)} MB. O servidor confirma o tipo pelo conteúdo do arquivo.`}
      >
        {(controle) => (
          <input
            {...controle}
            ref={entrada}
            type="file"
            name="arquivo"
            accept={EXTENSOES_ACEITAS.join(",")}
            disabled={enviar.isPending}
            onChange={(e) => escolher(e.target.files)}
            className="block w-full min-w-0 max-w-xl text-sm text-foreground file:mr-3 file:h-9 file:cursor-pointer file:rounded-md file:border file:border-input file:bg-surface file:px-3 file:text-sm file:font-medium file:text-foreground hover:file:bg-surface-muted disabled:opacity-60"
          />
        )}
      </Campo>
      {arquivo && !erro ? (
        <p className="text-xs text-muted-foreground">
          Selecionado: <span className="break-all text-foreground">{arquivo.name}</span> (
          {formatarBytes(arquivo.size)})
        </p>
      ) : null}

      {enviar.isPending ? (
        <div className="max-w-xl space-y-1.5">
          <progress
            id={idProgresso}
            max={1}
            value={progresso ?? undefined}
            aria-label={`Envio da versão ${proxima}`}
            className="h-2 w-full overflow-hidden rounded-full bg-surface-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-surface-muted [&::-webkit-progress-value]:bg-primary"
          />
          <p role="status" className="text-xs text-muted-foreground">
            {percentual === null || percentual >= 100
              ? "Enviando e conferindo o arquivo no servidor…"
              : `Enviando… ${percentual}%`}
          </p>
        </div>
      ) : null}

      <AlertaProblema problema={enviar.isError ? problemaDe(enviar.error) : null} />
      {enviada ? (
        <Alert variant="sucesso" titulo={`Versão ${enviada.versao} enviada`}>
          {enviada.nome_original} ({rotuloMime(enviada.tipo_mime)}, {formatarBytes(enviada.tamanho_bytes)}).
          SHA-256 <code className="font-mono text-xs">{abreviarHash(enviada.sha256, 16)}</code>.
        </Alert>
      ) : null}

      <Button type="submit" variant="secondary" carregando={enviar.isPending}>
        {enviar.isPending ? null : <Upload aria-hidden="true" />}
        {enviar.isPending ? "Enviando…" : `Enviar versão ${proxima}`}
      </Button>
    </form>
  );
}
