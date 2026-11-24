"use client";

import { ClipboardList, ListPlus, Target } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { ValorMonetario } from "@/components/dados/valor";
import { Secao } from "@/components/shell/cabecalho-pagina";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Campo } from "@/components/ui/text-field";
import { Textarea } from "@/components/ui/textarea";
import { errosPorCampo, problemaDe } from "@/lib/api";
import {
  documentosComArquivo,
  OPCOES_STATUS_APROVACAO,
  rotuloStatusPlano,
  rotuloTipoDocumento,
  STATUS_PLANO,
  useAdicionarItemDespesa,
  useAdicionarMeta,
  useSalvarPlano,
  type DocumentoDossie,
  type StatusAprovacao,
} from "@/lib/dossies";
import { formatarMoeda } from "@/lib/formatacao";
import { converterValorBrasileiro } from "@/lib/valores";

import { StatusPlano } from "./rotulos";

const classeCaixa = "rounded-md border bg-surface p-4 sm:p-5";
const ELEMENTO = /^[0-9]([.][0-9]{1,2}){0,4}$/;

/** Rótulo do documento em listas de seleção (título, tipo e versão atual). */
export function rotuloOpcaoDocumento(documento: DocumentoDossie): string {
  const versao = documento.versao_atual > 0 ? `versão ${documento.versao_atual}` : "sem arquivo";
  return `${documento.titulo} — ${rotuloTipoDocumento(documento.tipo)} (${versao})`;
}

function contador(atual: number, maximo: number) {
  return `${atual.toLocaleString("pt-BR")} de ${maximo.toLocaleString("pt-BR")} caracteres.`;
}

export function AbaPlano({
  dossieId,
  planoStatus,
  documentos,
  editar,
}: {
  dossieId: string;
  planoStatus: string;
  documentos: DocumentoDossie[];
  editar: boolean;
}) {
  const registrado = planoStatus !== "nao_registrado";
  return (
    <div className="space-y-8">
      <Secao
        id="plano-situacao-titulo"
        titulo="Situação do plano de trabalho"
        descricao="O plano registra objeto, estratégias, vigência, status de aprovação e evidência; metas e elementos de despesa são acrescentados a ele."
      >
        <div className={`${classeCaixa} space-y-3`}>
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <StatusPlano status={planoStatus} />
            <span className="text-muted-foreground">
              {STATUS_PLANO[planoStatus]?.descricao ?? ""}
            </span>
          </p>
          <p className="text-xs leading-5 text-muted-foreground">
            A API informa apenas o status de aprovação do plano registrado; objeto, estratégias,
            vigência, metas e elementos já registrados não são devolvidos para exibição. Salvar o
            formulário de novo substitui o plano registrado por completo.
          </p>
        </div>
      </Secao>

      {editar ? (
        <>
          <FormularioPlano dossieId={dossieId} registrado={registrado} documentos={documentos} />
          {registrado ? (
            <div className="grid gap-6 xl:grid-cols-2">
              <FormularioMeta dossieId={dossieId} />
              <FormularioItem dossieId={dossieId} />
            </div>
          ) : (
            <Alert variant="info" titulo="Metas e elementos de despesa">
              Registre o plano de trabalho antes de adicionar metas e elementos de despesa.
            </Alert>
          )}
        </>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ plano

type CamposPlano =
  | "objeto"
  | "estrategias"
  | "vigencia_inicio"
  | "vigencia_fim"
  | "status_aprovacao"
  | "documento_evidencia_id";

function FormularioPlano({
  dossieId,
  registrado,
  documentos,
}: {
  dossieId: string;
  registrado: boolean;
  documentos: DocumentoDossie[];
}) {
  const salvar = useSalvarPlano(dossieId);
  const formulario = useRef<HTMLFormElement>(null);
  const evidencias = documentosComArquivo(documentos);
  const [objeto, setObjeto] = useState("");
  const [estrategias, setEstrategias] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [status, setStatus] = useState<StatusAprovacao>("nao_informado");
  const [evidencia, setEvidencia] = useState("");
  const [erros, setErros] = useState<Partial<Record<CamposPlano, string>>>({});
  const [salvoComo, setSalvoComo] = useState<StatusAprovacao | null>(null);

  const apiErros = salvar.isError ? errosPorCampo(problemaDe(salvar.error)) : {};
  const erro = (campo: CamposPlano) => erros[campo] ?? apiErros[campo];
  const limpar = (campo: CamposPlano) => setErros((a) => ({ ...a, [campo]: undefined }));

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setSalvoComo(null);
    const novos: Partial<Record<CamposPlano, string>> = {};
    const objetoLimpo = objeto.trim();
    if (objetoLimpo.length < 3) novos.objeto = "Descreva o objeto com ao menos 3 caracteres.";
    if (inicio && fim && fim < inicio) {
      novos.vigencia_fim = "O fim da vigência não pode ser anterior ao início.";
    }
    if (status === "aprovado" && !evidencia) {
      novos.documento_evidencia_id =
        "Plano aprovado exige documento de evidência com arquivo enviado (ex.: plano aprovado ou parecer).";
    }
    setErros(novos);
    const ordem: CamposPlano[] = ["objeto", "vigencia_fim", "documento_evidencia_id"];
    const primeiro = ordem.find((c) => novos[c]);
    if (primeiro) {
      formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus();
      return;
    }
    salvar.mutate(
      {
        objeto: objetoLimpo,
        estrategias: estrategias.trim() || null,
        vigencia_inicio: inicio || null,
        vigencia_fim: fim || null,
        status_aprovacao: status,
        documento_evidencia_id: evidencia || null,
      },
      { onSuccess: () => setSalvoComo(status) },
    );
  }

  return (
    <section aria-labelledby="plano-form-titulo" className={classeCaixa}>
      <h2 id="plano-form-titulo" className="flex items-center gap-2 text-base font-semibold">
        <ClipboardList className="size-4 text-muted-foreground" aria-hidden="true" />
        {registrado ? "Substituir plano registrado" : "Registrar plano de trabalho"}
      </h2>
      <form ref={formulario} noValidate onSubmit={enviar} className="mt-4 space-y-4">
        <Campo
          id="plano-objeto"
          rotulo="Objeto"
          erro={erro("objeto")}
          descricao={contador(objeto.length, 4000)}
        >
          {(controle) => (
            <Textarea
              {...controle}
              name="objeto"
              rows={3}
              maxLength={4000}
              value={objeto}
              onChange={(e) => {
                setObjeto(e.target.value);
                limpar("objeto");
              }}
            />
          )}
        </Campo>
        <Campo
          id="plano-estrategias"
          rotulo="Estratégias de execução (opcional)"
          erro={erro("estrategias")}
          descricao={contador(estrategias.length, 8000)}
        >
          {(controle) => (
            <Textarea
              {...controle}
              name="estrategias"
              rows={3}
              maxLength={8000}
              value={estrategias}
              onChange={(e) => setEstrategias(e.target.value)}
            />
          )}
        </Campo>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Campo id="plano-inicio" rotulo="Início da vigência" erro={erro("vigencia_inicio")}>
            {(controle) => (
              <Input
                {...controle}
                name="vigencia_inicio"
                type="date"
                value={inicio}
                onChange={(e) => {
                  setInicio(e.target.value);
                  limpar("vigencia_fim");
                }}
              />
            )}
          </Campo>
          <Campo id="plano-fim" rotulo="Fim da vigência" erro={erro("vigencia_fim")}>
            {(controle) => (
              <Input
                {...controle}
                name="vigencia_fim"
                type="date"
                value={fim}
                min={inicio || undefined}
                onChange={(e) => {
                  setFim(e.target.value);
                  limpar("vigencia_fim");
                }}
              />
            )}
          </Campo>
          <Campo id="plano-status" rotulo="Status de aprovação" erro={erro("status_aprovacao")}>
            {(controle) => (
              <Select
                {...controle}
                name="status_aprovacao"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as StatusAprovacao);
                  limpar("documento_evidencia_id");
                }}
              >
                {OPCOES_STATUS_APROVACAO.map((opcao) => (
                  <option key={opcao} value={opcao}>
                    {rotuloStatusPlano(opcao)}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
          <Campo
            id="plano-evidencia"
            rotulo={status === "aprovado" ? "Documento de evidência" : "Documento de evidência (opcional)"}
            erro={erro("documento_evidencia_id")}
            descricao={
              evidencias.length === 0
                ? "Nenhum documento com arquivo enviado. Envie o arquivo na aba Documentos."
                : "Somente documentos com arquivo enviado."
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
        </div>
        <AlertaProblema problema={salvar.isError ? problemaDe(salvar.error) : null} />
        {salvoComo ? (
          <Alert variant="sucesso" titulo="Plano de trabalho registrado">
            Status de aprovação: {rotuloStatusPlano(salvoComo)}. O relatório e as ressalvas foram
            atualizados.
          </Alert>
        ) : null}
        <Button type="submit" carregando={salvar.isPending}>
          {salvar.isPending ? "Salvando…" : registrado ? "Substituir plano" : "Registrar plano"}
        </Button>
      </form>
    </section>
  );
}

// ------------------------------------------------------------------ metas e itens

interface Registro {
  id: string;
  titulo: string;
  detalhe?: ReactNode;
}

function RegistradosNestaSessao({ registros, rotulo }: { registros: Registro[]; rotulo: string }) {
  if (registros.length === 0) return null;
  return (
    <div className="space-y-2 border-t pt-4">
      <h4 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {rotulo} nesta sessão
      </h4>
      <ul aria-label={`${rotulo} nesta sessão`} className="space-y-2 text-sm">
        {registros.map((registro) => (
          <li key={registro.id} className="rounded-sm border bg-surface-muted/40 px-3 py-2">
            <span className="block break-words font-medium">{registro.titulo}</span>
            {registro.detalhe ? (
              <span className="block text-xs text-muted-foreground">{registro.detalhe}</span>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        A API não devolve a lista de registros já gravados; aqui aparecem só os adicionados nesta
        página.
      </p>
    </div>
  );
}

type CamposMeta = "descricao" | "indicador" | "meta";

function FormularioMeta({ dossieId }: { dossieId: string }) {
  const adicionar = useAdicionarMeta(dossieId);
  const formulario = useRef<HTMLFormElement>(null);
  const [descricao, setDescricao] = useState("");
  const [indicador, setIndicador] = useState("");
  const [meta, setMeta] = useState("");
  const [erros, setErros] = useState<Partial<Record<CamposMeta, string>>>({});
  const [registros, setRegistros] = useState<Registro[]>([]);
  const apiErros = adicionar.isError ? errosPorCampo(problemaDe(adicionar.error)) : {};

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const texto = descricao.trim();
    if (texto.length < 3) {
      setErros({ descricao: "Descreva a meta com ao menos 3 caracteres." });
      formulario.current?.querySelector<HTMLElement>('[name="descricao"]')?.focus();
      return;
    }
    setErros({});
    const dados = { descricao: texto, indicador: indicador.trim() || null, meta: meta.trim() || null };
    adicionar.mutate(dados, {
      onSuccess: (criado) => {
        setRegistros((atuais) => [
          {
            id: criado.id,
            titulo: dados.descricao,
            detalhe:
              [dados.indicador && `Indicador: ${dados.indicador}`, dados.meta && `Meta: ${dados.meta}`]
                .filter(Boolean)
                .join(" · ") || undefined,
          },
          ...atuais,
        ]);
        setDescricao("");
        setIndicador("");
        setMeta("");
      },
    });
  }

  return (
    <section aria-labelledby="meta-form-titulo" className={classeCaixa}>
      <h3 id="meta-form-titulo" className="flex items-center gap-2 text-base font-semibold">
        <Target className="size-4 text-muted-foreground" aria-hidden="true" />
        Adicionar meta
      </h3>
      <form ref={formulario} noValidate onSubmit={enviar} className="mt-4 space-y-4">
        <Campo id="meta-descricao" rotulo="Descrição da meta" erro={erros.descricao ?? apiErros.descricao}>
          {(controle) => (
            <Textarea
              {...controle}
              name="descricao"
              rows={2}
              maxLength={2000}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          )}
        </Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo id="meta-indicador" rotulo="Indicador (opcional)" erro={apiErros.indicador}>
            {(controle) => (
              <Input
                {...controle}
                name="indicador"
                maxLength={500}
                value={indicador}
                onChange={(e) => setIndicador(e.target.value)}
              />
            )}
          </Campo>
          <Campo id="meta-valor" rotulo="Meta quantitativa (opcional)" erro={apiErros.meta}>
            {(controle) => (
              <Input
                {...controle}
                name="meta"
                maxLength={200}
                value={meta}
                placeholder="Ex.: 1.200 atendimentos"
                onChange={(e) => setMeta(e.target.value)}
              />
            )}
          </Campo>
        </div>
        <AlertaProblema problema={adicionar.isError ? problemaDe(adicionar.error) : null} />
        <Button type="submit" variant="secondary" carregando={adicionar.isPending}>
          {adicionar.isPending ? null : <ListPlus aria-hidden="true" />}
          {adicionar.isPending ? "Adicionando…" : "Adicionar meta"}
        </Button>
        <RegistradosNestaSessao registros={registros} rotulo="Metas adicionadas" />
      </form>
    </section>
  );
}

type CamposItem = "elemento" | "descricao" | "valor_autorizado";

function FormularioItem({ dossieId }: { dossieId: string }) {
  const adicionar = useAdicionarItemDespesa(dossieId);
  const formulario = useRef<HTMLFormElement>(null);
  const [elemento, setElemento] = useState("");
  const [descricao, setDescricao] = useState("");
  const [valor, setValor] = useState("");
  const [erros, setErros] = useState<Partial<Record<CamposItem, string>>>({});
  const [registros, setRegistros] = useState<Registro[]>([]);
  const apiErros = adicionar.isError ? errosPorCampo(problemaDe(adicionar.error)) : {};
  const conversao = valor.trim() ? converterValorBrasileiro(valor, { permitirZero: true }) : null;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const novos: Partial<Record<CamposItem, string>> = {};
    const codigo = elemento.trim();
    const texto = descricao.trim();
    if (codigo && !ELEMENTO.test(codigo)) {
      novos.elemento = "Use o formato do elemento de despesa, com pontos (ex.: 3.3.90.30).";
    }
    if (texto.length < 3) novos.descricao = "Descreva o elemento com ao menos 3 caracteres.";
    if (conversao && !conversao.ok) novos.valor_autorizado = conversao.erro;
    setErros(novos);
    const primeiro = (["elemento", "descricao", "valor_autorizado"] as const).find((c) => novos[c]);
    if (primeiro) {
      formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus();
      return;
    }
    const valorApi = conversao?.ok ? conversao.valor : null;
    adicionar.mutate(
      { elemento: codigo || null, descricao: texto, valor_autorizado: valorApi },
      {
        onSuccess: (criado) => {
          setRegistros((atuais) => [
            {
              id: criado.id,
              titulo: `${codigo ? `${codigo} — ` : ""}${texto}`,
              detalhe: (
                <>
                  Valor autorizado: <ValorMonetario valor={valorApi} />
                </>
              ),
            },
            ...atuais,
          ]);
          setElemento("");
          setDescricao("");
          setValor("");
        },
      },
    );
  }

  return (
    <section aria-labelledby="item-form-titulo" className={classeCaixa}>
      <h3 id="item-form-titulo" className="flex items-center gap-2 text-base font-semibold">
        <ListPlus className="size-4 text-muted-foreground" aria-hidden="true" />
        Adicionar elemento de despesa
      </h3>
      <form ref={formulario} noValidate onSubmit={enviar} className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
          <Campo
            id="item-elemento"
            rotulo="Elemento (opcional)"
            erro={erros.elemento ?? apiErros.elemento}
            descricao="Ex.: 3.3.90.30"
          >
            {(controle) => (
              <Input
                {...controle}
                name="elemento"
                inputMode="decimal"
                autoComplete="off"
                maxLength={14}
                value={elemento}
                onChange={(e) => setElemento(e.target.value)}
              />
            )}
          </Campo>
          <Campo
            id="item-descricao"
            rotulo="Descrição do elemento"
            erro={erros.descricao ?? apiErros.descricao}
          >
            {(controle) => (
              <Input
                {...controle}
                name="descricao"
                maxLength={1000}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            )}
          </Campo>
        </div>
        <Campo
          id="item-valor"
          rotulo="Valor autorizado no plano (opcional)"
          erro={erros.valor_autorizado ?? apiErros.valor_autorizado}
          descricao={
            conversao?.ok
              ? `Será registrado: ${formatarMoeda(conversao.valor)}.`
              : "Formato brasileiro, ex.: 1.500,00. Valor autorizado no plano não é execução."
          }
        >
          {(controle) => (
            <Input
              {...controle}
              name="valor_autorizado"
              inputMode="decimal"
              autoComplete="off"
              maxLength={24}
              placeholder="0,00"
              value={valor}
              className="sm:max-w-60"
              onChange={(e) => {
                setValor(e.target.value);
                setErros((a) => ({ ...a, valor_autorizado: undefined }));
              }}
            />
          )}
        </Campo>
        <AlertaProblema problema={adicionar.isError ? problemaDe(adicionar.error) : null} />
        <Button type="submit" variant="secondary" carregando={adicionar.isPending}>
          {adicionar.isPending ? null : <ListPlus aria-hidden="true" />}
          {adicionar.isPending ? "Adicionando…" : "Adicionar elemento"}
        </Button>
        <RegistradosNestaSessao registros={registros} rotulo="Elementos adicionados" />
      </form>
    </section>
  );
}
