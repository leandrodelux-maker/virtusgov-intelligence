"use client";

import { FileCheck2, FileX2, ListChecks, ShieldAlert } from "lucide-react";
import { useMemo, useRef, useState, type FormEvent } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { EstadoVazio } from "@/components/dados/estados";
import { Secao } from "@/components/shell/cabecalho-pagina";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { GrupoRadio } from "@/components/ui/grupo-radio";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { Campo } from "@/components/ui/text-field";
import { Textarea } from "@/components/ui/textarea";
import { ErroApi, errosPorCampo, problemaDe } from "@/lib/api";
import {
  documentosComArquivo,
  rotuloStatusElegibilidade,
  STATUS_ELEGIBILIDADE,
  useRevisarElegibilidade,
  type DocumentoDossie,
  type ItemMatriz,
  type StatusElegibilidade as Status,
} from "@/lib/dossies";
import { formatarInstante, NAO_INFORMADO } from "@/lib/formatacao";

import { rotuloOpcaoDocumento } from "./aba-plano";
import { StatusElegibilidade } from "./rotulos";

const classeCaixa = "rounded-md border bg-surface p-4 sm:p-5";
const coluna = criarColunas<ItemMatriz>();

const COLUNAS: ColunasTabela<ItemMatriz> = [
  coluna.accessor("despesa", {
    header: "Despesa",
    meta: { cabecalhoDaLinha: true, classe: "min-w-48" },
    cell: (info) => <span className="break-words font-medium">{info.getValue()}</span>,
  }),
  coluna.accessor("elemento", {
    header: "Elemento",
    meta: { classe: "whitespace-nowrap tabular-nums" },
    cell: (info) =>
      info.getValue() ?? <span className="text-muted-foreground">{NAO_INFORMADO}</span>,
  }),
  coluna.accessor("status", {
    header: "Situação",
    cell: (info) => <StatusElegibilidade status={info.getValue()} />,
  }),
  coluna.accessor("justificativa", {
    header: "Justificativa",
    meta: { classe: "min-w-64" },
    cell: (info) => <span className="block whitespace-pre-line break-words">{info.getValue()}</span>,
  }),
  coluna.accessor("tem_evidencia", {
    header: "Evidência documental",
    meta: { classe: "whitespace-nowrap" },
    cell: (info) =>
      info.getValue() ? (
        <span className="inline-flex items-center gap-1.5">
          <FileCheck2 className="size-4 text-success" aria-hidden="true" />
          Documento anexado
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <FileX2 className="size-4" aria-hidden="true" />
          Sem evidência
        </span>
      ),
  }),
  coluna.accessor("revisado_em", {
    header: "Revisado em",
    meta: { classe: "whitespace-nowrap" },
    cell: (info) => <time dateTime={info.getValue()}>{formatarInstante(info.getValue())}</time>,
  }),
];

export function AbaElegibilidade({
  dossieId,
  matriz,
  documentos,
  editar,
}: {
  dossieId: string;
  matriz: ItemMatriz[];
  documentos: DocumentoDossie[];
  editar: boolean;
}) {
  const contagem = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const item of matriz) mapa.set(item.status, (mapa.get(item.status) ?? 0) + 1);
    return mapa;
  }, [matriz]);

  return (
    <div className="space-y-8">
      <Secao
        id="elegibilidade-legenda-titulo"
        titulo="Como ler a matriz de elegibilidade"
        descricao="Cada revisão registra a despesa, a situação, a justificativa e, quando houver, o documento de evidência. O revisor e a data são registrados pelo servidor."
      >
        <ul aria-label="Situações e contagem na matriz" className="flex flex-wrap gap-2">
          {STATUS_ELEGIBILIDADE.map((status) => (
            <li
              key={status.valor}
              className="flex flex-wrap items-center gap-2 rounded-md border bg-surface px-3 py-2"
            >
              <StatusElegibilidade status={status.valor} />
              <span className="text-xs tabular-nums text-muted-foreground">
                {contagem.get(status.valor) ?? 0} na matriz
              </span>
            </li>
          ))}
        </ul>
        <details className="group rounded-md border bg-surface">
          <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium">O que significa cada situação</summary>
          <dl className="grid gap-3 border-t px-4 py-3 md:grid-cols-2">
            {STATUS_ELEGIBILIDADE.map((status) => (
              <div key={status.valor} className="space-y-1">
                <dt>
                  <StatusElegibilidade status={status.valor} />
                </dt>
                <dd className="text-sm leading-6 text-muted-foreground">{status.descricao}</dd>
              </div>
            ))}
          </dl>
        </details>
        <Alert variant="aviso" titulo="Nenhuma situação autoriza a despesa">
          A matriz registra a revisão técnica; a decisão cabe à autoridade competente. A ação
          orçamentária, isoladamente, não comprova a elegibilidade de uma despesa.
        </Alert>
      </Secao>

      <Secao
        id="elegibilidade-matriz-titulo"
        titulo="Matriz de elegibilidade"
        descricao="Revisões em ordem de registro. Uma nova revisão da mesma despesa entra como nova linha; nenhuma é apagada."
      >
        {matriz.length === 0 ? (
          <EstadoVazio icone={ListChecks} titulo="Nenhuma revisão registrada">
            <p>
              Sem revisões, nenhuma despesa deste dossiê tem elegibilidade analisada: todas
              permanecem como não verificadas.
            </p>
          </EstadoVazio>
        ) : (
          <TabelaDados
            colunas={COLUNAS}
            dados={matriz}
            idDaLinha={(item) => `${item.revisado_em}-${item.despesa}`}
            legenda={`Matriz de elegibilidade do dossiê: ${matriz.length} ${matriz.length === 1 ? "revisão" : "revisões"}. Situações: confirmado documentalmente, condicionado, incompatível ou não verificado; horários de Brasília.`}
            rotuloRegiao="Matriz de elegibilidade (role horizontalmente para ver todas as colunas)"
          />
        )}
      </Secao>

      {editar ? <FormularioRevisao dossieId={dossieId} documentos={documentos} /> : null}
    </div>
  );
}

type Campos = "despesa" | "elemento" | "status" | "justificativa" | "documento_evidencia_id" | "referencia";

function FormularioRevisao({
  dossieId,
  documentos,
}: {
  dossieId: string;
  documentos: DocumentoDossie[];
}) {
  const revisar = useRevisarElegibilidade(dossieId);
  const formulario = useRef<HTMLFormElement>(null);
  const evidencias = documentosComArquivo(documentos);
  const [despesa, setDespesa] = useState("");
  const [elemento, setElemento] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [justificativa, setJustificativa] = useState("");
  const [evidencia, setEvidencia] = useState("");
  const [referencia, setReferencia] = useState("");
  const [erros, setErros] = useState<Partial<Record<Campos, string>>>({});
  const [registrada, setRegistrada] = useState<{ despesa: string; status: Status } | null>(null);

  const problema = revisar.isError ? problemaDe(revisar.error) : null;
  const evidenciaRecusada =
    revisar.error instanceof ErroApi && revisar.error.codigo === "evidencia_obrigatoria";
  const apiErros = problema ? errosPorCampo(problema) : {};
  const erro = (campo: Campos) =>
    erros[campo] ??
    (campo === "documento_evidencia_id" && evidenciaRecusada ? problema?.detalhe : undefined) ??
    apiErros[campo];
  const limpar = (campo: Campos) => setErros((a) => ({ ...a, [campo]: undefined }));
  const exigeEvidencia = status === "confirmado_documentalmente";

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setRegistrada(null);
    const novos: Partial<Record<Campos, string>> = {};
    const despesaLimpa = despesa.trim();
    const justificativaLimpa = justificativa.trim();
    if (despesaLimpa.length < 3) novos.despesa = "Descreva a despesa com ao menos 3 caracteres.";
    if (!status) novos.status = "Selecione a situação da despesa.";
    if (justificativaLimpa.length < 10) {
      novos.justificativa = "A justificativa deve ter ao menos 10 caracteres.";
    }
    if (exigeEvidencia && !evidencia) {
      novos.documento_evidencia_id =
        "Confirmação documental exige um documento de evidência com arquivo enviado. Use “Condicionado” ou “Não verificado” enquanto não houver evidência.";
    }
    setErros(novos);
    const ordem: Campos[] = ["despesa", "status", "justificativa", "documento_evidencia_id"];
    const primeiro = ordem.find((c) => novos[c]);
    if (primeiro || !status) {
      const alvo =
        primeiro === "status"
          ? formulario.current?.querySelector<HTMLElement>('[name="status"]')
          : formulario.current?.querySelector<HTMLElement>(`[name="${primeiro ?? "status"}"]`);
      alvo?.focus();
      return;
    }
    revisar.mutate(
      {
        despesa: despesaLimpa,
        elemento: elemento.trim() || null,
        status,
        justificativa: justificativaLimpa,
        documento_evidencia_id: evidencia || null,
        referencia: referencia.trim() || null,
      },
      {
        onSuccess: () => {
          setRegistrada({ despesa: despesaLimpa, status });
          setDespesa("");
          setElemento("");
          setStatus("");
          setJustificativa("");
          setEvidencia("");
          setReferencia("");
        },
      },
    );
  }

  return (
    <section aria-labelledby="revisao-form-titulo" className={classeCaixa}>
      <h2 id="revisao-form-titulo" className="flex items-center gap-2 text-base font-semibold">
        <ShieldAlert className="size-4 text-muted-foreground" aria-hidden="true" />
        Registrar revisão de elegibilidade
      </h2>
      <form ref={formulario} noValidate onSubmit={enviar} className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)]">
          <Campo id="revisao-despesa" rotulo="Despesa" erro={erro("despesa")}>
            {(controle) => (
              <Input
                {...controle}
                name="despesa"
                maxLength={500}
                autoComplete="off"
                placeholder="Ex.: Aquisição de material de consumo"
                value={despesa}
                onChange={(e) => {
                  setDespesa(e.target.value);
                  limpar("despesa");
                }}
              />
            )}
          </Campo>
          <Campo id="revisao-elemento" rotulo="Elemento (opcional)" erro={erro("elemento")}>
            {(controle) => (
              <Input
                {...controle}
                name="elemento"
                maxLength={20}
                autoComplete="off"
                placeholder="3.3.90.30"
                value={elemento}
                onChange={(e) => setElemento(e.target.value)}
              />
            )}
          </Campo>
        </div>

        <GrupoRadio
          id="revisao-status"
          nome="status"
          legenda="Situação da despesa"
          opcoes={STATUS_ELEGIBILIDADE.map((s) => ({
            valor: s.valor,
            rotulo: s.rotulo,
            descricao: s.descricao,
          }))}
          valor={status}
          colunas={2}
          erro={erro("status")}
          aoAlterar={(valor) => {
            setStatus(valor);
            limpar("status");
            limpar("documento_evidencia_id");
          }}
        />

        <Campo
          id="revisao-justificativa"
          rotulo="Justificativa"
          erro={erro("justificativa")}
          descricao={`Mínimo de 10 caracteres. ${justificativa.trim().length.toLocaleString("pt-BR")} de 4.000.`}
        >
          {(controle) => (
            <Textarea
              {...controle}
              name="justificativa"
              rows={3}
              maxLength={4000}
              value={justificativa}
              onChange={(e) => {
                setJustificativa(e.target.value);
                limpar("justificativa");
              }}
            />
          )}
        </Campo>

        <div className="grid gap-4 md:grid-cols-2">
          <Campo
            id="revisao-evidencia"
            rotulo={exigeEvidencia ? "Documento de evidência" : "Documento de evidência (opcional)"}
            erro={erro("documento_evidencia_id")}
            descricao={
              evidencias.length === 0
                ? "Nenhum documento com arquivo enviado neste dossiê. Envie um arquivo na aba Documentos para usá-lo como evidência."
                : "Obrigatório para “Confirmado documentalmente”. Somente documentos com arquivo enviado."
            }
          >
            {(controle) => (
              <Select
                {...controle}
                name="documento_evidencia_id"
                value={evidencia}
                onChange={(e) => {
                  setEvidencia(e.target.value);
                  limpar("documento_evidencia_id");
                }}
              >
                <option value="">Nenhum</option>
                {evidencias.map((documento) => (
                  <option key={documento.id} value={documento.id}>
                    {rotuloOpcaoDocumento(documento)}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
          <Campo
            id="revisao-referencia"
            rotulo="Referência (opcional)"
            erro={erro("referencia")}
            descricao="Norma, cláusula do plano ou página do documento que fundamenta a revisão."
          >
            {(controle) => (
              <Input
                {...controle}
                name="referencia"
                maxLength={500}
                autoComplete="off"
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
              />
            )}
          </Campo>
        </div>

        {problema && !evidenciaRecusada ? <AlertaProblema problema={problema} /> : null}
        {registrada ? (
          <Alert variant="sucesso" titulo="Revisão registrada">
            “{registrada.despesa}”: {rotuloStatusElegibilidade(registrada.status)}. A matriz e as
            ressalvas do relatório foram atualizadas.
          </Alert>
        ) : null}
        <Button type="submit" carregando={revisar.isPending}>
          {revisar.isPending ? "Registrando…" : "Registrar revisão"}
        </Button>
      </form>
    </section>
  );
}
