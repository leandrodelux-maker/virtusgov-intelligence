"use client";

import { ArrowDownLeft, ArrowUpRight, Link2, Scale, Wallet } from "lucide-react";
import { useCallback, useId, useMemo, useRef, useState, type FormEvent } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { ValorMonetario } from "@/components/dados/valor";
import { Secao } from "@/components/shell/cabecalho-pagina";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { GrupoRadio } from "@/components/ui/grupo-radio";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { Campo } from "@/components/ui/text-field";
import { Textarea } from "@/components/ui/textarea";
import { errosPorCampo, problemaDe } from "@/lib/api";
import {
  useConciliar,
  useRegistrarLancamento,
  type DocumentoDossie,
  type NovaConciliacao,
  type NovoLancamento,
  type ValoresDossie,
} from "@/lib/dossies";
import { abreviarHash, formatarData, formatarMoeda } from "@/lib/formatacao";
import { converterValorBrasileiro } from "@/lib/valores";

import { rotuloOpcaoDocumento } from "./aba-plano";
import { ValoresSeparados } from "./valores-separados";

const classeCaixa = "rounded-md border bg-surface p-4 sm:p-5";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DOCUMENTO_FEDERAL = /^[0-9A-Za-z]{10,40}$/;
const OUTRO = "__outro";

type TipoLancamento = NovoLancamento["tipo"];
type StatusConciliacao = NovaConciliacao["status"];

/** Lançamento registrado nesta página (a API não lista lançamentos já gravados). */
interface LancamentoSessao {
  id: string;
  data: string;
  descricao: string;
  tipo: TipoLancamento;
  valor: string;
}

const ROTULO_TIPO: Record<TipoLancamento, string> = { credito: "Crédito", debito: "Débito" };

export function AbaExecucao({
  dossieId,
  documentos,
  valores,
  temEmenda,
  editar,
}: {
  dossieId: string;
  documentos: DocumentoDossie[];
  valores: ValoresDossie;
  temEmenda: boolean;
  editar: boolean;
}) {
  const idBase = useId();
  const [lancamentos, setLancamentos] = useState<LancamentoSessao[]>([]);
  const [paraConciliar, setParaConciliar] = useState<string>("");

  const conciliar = useCallback((id: string) => {
    setParaConciliar(id);
    window.requestAnimationFrame(() => document.getElementById("conciliacao-lancamento")?.focus());
  }, []);

  return (
    <div className="space-y-8">
      <Secao
        id="execucao-totais-titulo"
        titulo="Totais da execução"
        descricao="Lançamentos locais (manuais) ficam separados do dado federal. A conciliação é manual e explícita: nada é contabilizado automaticamente."
      >
        <ValoresSeparados idBase={`${idBase}-execucao`} valores={valores} temEmenda={temEmenda} />
      </Secao>

      {editar ? (
        <>
          <FormularioLancamento
            dossieId={dossieId}
            documentos={documentos}
            aoRegistrar={(lancamento) => setLancamentos((atuais) => [lancamento, ...atuais])}
          />
          <LancamentosDaSessao lancamentos={lancamentos} aoConciliar={conciliar} />
          <FormularioConciliacao
            dossieId={dossieId}
            lancamentos={lancamentos}
            selecionado={paraConciliar}
            aoSelecionar={setParaConciliar}
          />
        </>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ lançamento

type CamposLancamento = "data" | "descricao" | "tipo" | "valor" | "documento_id";

function FormularioLancamento({
  dossieId,
  documentos,
  aoRegistrar,
}: {
  dossieId: string;
  documentos: DocumentoDossie[];
  aoRegistrar: (lancamento: LancamentoSessao) => void;
}) {
  const registrar = useRegistrarLancamento(dossieId);
  const formulario = useRef<HTMLFormElement>(null);
  const [data, setData] = useState("");
  const [descricao, setDescricao] = useState("");
  const [tipo, setTipo] = useState<TipoLancamento | "">("");
  const [valor, setValor] = useState("");
  const [documento, setDocumento] = useState("");
  const [erros, setErros] = useState<Partial<Record<CamposLancamento, string>>>({});
  const [registrado, setRegistrado] = useState<LancamentoSessao | null>(null);
  const apiErros = registrar.isError ? errosPorCampo(problemaDe(registrar.error)) : {};
  const erro = (campo: CamposLancamento) => erros[campo] ?? apiErros[campo];
  const limpar = (campo: CamposLancamento) => setErros((a) => ({ ...a, [campo]: undefined }));
  const conversao = valor.trim() ? converterValorBrasileiro(valor) : null;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setRegistrado(null);
    const novos: Partial<Record<CamposLancamento, string>> = {};
    const descricaoLimpa = descricao.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) novos.data = "Informe a data do lançamento.";
    if (descricaoLimpa.length < 3) novos.descricao = "Descreva o lançamento com ao menos 3 caracteres.";
    if (!tipo) novos.tipo = "Selecione crédito ou débito.";
    const resultado = converterValorBrasileiro(valor);
    if (!resultado.ok) novos.valor = resultado.erro;
    setErros(novos);
    const primeiro = (["data", "descricao", "tipo", "valor"] as const).find((c) => novos[c]);
    if (primeiro || !tipo || !resultado.ok) {
      formulario.current?.querySelector<HTMLElement>(`[name="${primeiro ?? "valor"}"]`)?.focus();
      return;
    }
    const dados: NovoLancamento = {
      data,
      descricao: descricaoLimpa,
      tipo,
      // string decimal com ponto ("1500.00"), convertida sem float
      valor: resultado.valor,
      documento_id: documento || null,
    };
    registrar.mutate(dados, {
      onSuccess: (criado) => {
        const lancamento = { id: criado.id, data, descricao: descricaoLimpa, tipo, valor: resultado.valor };
        aoRegistrar(lancamento);
        setRegistrado(lancamento);
        setDescricao("");
        setValor("");
        setDocumento("");
      },
    });
  }

  return (
    <section aria-labelledby="lancamento-form-titulo" className={classeCaixa}>
      <h2 id="lancamento-form-titulo" className="flex items-center gap-2 text-base font-semibold">
        <Wallet className="size-4 text-muted-foreground" aria-hidden="true" />
        Registrar lançamento local
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Movimentação registrada pela organização (ex.: crédito do extrato, pagamento a
        fornecedor). Não altera o dado federal.
      </p>
      <form ref={formulario} noValidate onSubmit={enviar} className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
          <Campo id="lancamento-data" rotulo="Data" erro={erro("data")}>
            {(controle) => (
              <Input
                {...controle}
                name="data"
                type="date"
                value={data}
                onChange={(e) => {
                  setData(e.target.value);
                  limpar("data");
                }}
              />
            )}
          </Campo>
          <Campo id="lancamento-descricao" rotulo="Descrição do lançamento" erro={erro("descricao")}>
            {(controle) => (
              <Input
                {...controle}
                name="descricao"
                maxLength={500}
                autoComplete="off"
                value={descricao}
                onChange={(e) => {
                  setDescricao(e.target.value);
                  limpar("descricao");
                }}
              />
            )}
          </Campo>
        </div>
        <GrupoRadio
          id="lancamento-tipo"
          nome="tipo"
          legenda="Tipo"
          colunas={2}
          valor={tipo}
          erro={erro("tipo")}
          opcoes={[
            { valor: "credito", rotulo: "Crédito", descricao: "Entrada na conta do recurso." },
            { valor: "debito", rotulo: "Débito", descricao: "Saída da conta do recurso." },
          ]}
          aoAlterar={(novo) => {
            setTipo(novo);
            limpar("tipo");
          }}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <Campo
            id="lancamento-valor"
            rotulo="Valor"
            erro={erro("valor")}
            descricao={
              conversao?.ok
                ? `Será registrado: ${formatarMoeda(conversao.valor)}.`
                : "Formato brasileiro, ex.: 1.500,00."
            }
          >
            {(controle) => (
              <Input
                {...controle}
                name="valor"
                inputMode="decimal"
                autoComplete="off"
                maxLength={24}
                placeholder="0,00"
                value={valor}
                onChange={(e) => {
                  setValor(e.target.value);
                  limpar("valor");
                }}
              />
            )}
          </Campo>
          <Campo
            id="lancamento-documento"
            rotulo="Documento relacionado (opcional)"
            erro={erro("documento_id")}
            descricao="Ex.: extrato bancário ou comprovante registrado no dossiê."
          >
            {(controle) => (
              <Select
                {...controle}
                name="documento_id"
                value={documento}
                onChange={(e) => setDocumento(e.target.value)}
              >
                <option value="">Nenhum</option>
                {documentos.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {rotuloOpcaoDocumento(doc)}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
        </div>
        <AlertaProblema problema={registrar.isError ? problemaDe(registrar.error) : null} />
        {registrado ? (
          <Alert variant="sucesso" titulo="Lançamento registrado">
            {ROTULO_TIPO[registrado.tipo]} de {formatarMoeda(registrado.valor)} em{" "}
            {formatarData(registrado.data)}. Os totais foram atualizados; concilie-o abaixo quando
            houver documento correspondente.
          </Alert>
        ) : null}
        <Button type="submit" carregando={registrar.isPending}>
          {registrar.isPending ? "Registrando…" : "Registrar lançamento"}
        </Button>
      </form>
    </section>
  );
}

const colunaLancamento = criarColunas<LancamentoSessao>();

function LancamentosDaSessao({
  lancamentos,
  aoConciliar,
}: {
  lancamentos: LancamentoSessao[];
  aoConciliar: (id: string) => void;
}) {
  const colunas = useMemo(
    () =>
      [
        colunaLancamento.accessor("data", {
          header: "Data",
          meta: { classe: "whitespace-nowrap" },
          cell: (info) => <time dateTime={info.getValue()}>{formatarData(info.getValue())}</time>,
        }),
        colunaLancamento.accessor("descricao", {
          header: "Descrição",
          meta: { cabecalhoDaLinha: true, classe: "min-w-40" },
          cell: (info) => <span className="break-words">{info.getValue()}</span>,
        }),
        colunaLancamento.accessor("tipo", {
          header: "Tipo",
          cell: (info) => (
            <span className="inline-flex items-center gap-1.5">
              {info.row.original.tipo === "credito" ? (
                <ArrowDownLeft className="size-4 text-success" aria-hidden="true" />
              ) : (
                <ArrowUpRight className="size-4 text-danger" aria-hidden="true" />
              )}
              {ROTULO_TIPO[info.row.original.tipo]}
            </span>
          ),
        }),
        colunaLancamento.accessor("valor", {
          header: "Valor",
          meta: { numerico: true },
          cell: (info) => <ValorMonetario valor={info.getValue()} />,
        }),
        colunaLancamento.accessor("id", {
          header: "Identificador",
          meta: { classe: "whitespace-nowrap" },
          cell: (info) => (
            <code title={info.getValue()} className="font-mono text-xs">
              {abreviarHash(info.getValue(), 8)}
            </code>
          ),
        }),
        colunaLancamento.display({
          id: "conciliar",
          header: "Conciliação",
          cell: (info) => (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => aoConciliar(info.row.original.id)}
              aria-label={`Conciliar lançamento “${info.row.original.descricao}”`}
            >
              <Link2 aria-hidden="true" />
              Conciliar
            </Button>
          ),
        }),
      ] as ColunasTabela<LancamentoSessao>,
    [aoConciliar],
  );

  return (
    <Secao
      id="lancamentos-sessao-titulo"
      titulo="Lançamentos registrados nesta página"
      descricao="A API não devolve a lista de lançamentos já gravados — os totais por tipo aparecem acima e no relatório. Para conciliar um lançamento registrado antes, informe o identificador dele."
    >
      {lancamentos.length === 0 ? (
        <p className="rounded-md border border-dashed border-input bg-surface px-4 py-3 text-sm text-muted-foreground">
          Nenhum lançamento registrado nesta página.
        </p>
      ) : (
        <TabelaDados
          colunas={colunas}
          dados={lancamentos}
          idDaLinha={(l) => l.id}
          legenda="Lançamentos locais registrados nesta página, do mais recente para o mais antigo."
          rotuloRegiao="Lançamentos registrados nesta página (role horizontalmente para ver todas as colunas)"
        />
      )}
    </Secao>
  );
}

// ------------------------------------------------------------------ conciliação

type CamposConciliacao = "lancamento_id" | "status" | "documento_financeiro" | "nota";

function FormularioConciliacao({
  dossieId,
  lancamentos,
  selecionado,
  aoSelecionar,
}: {
  dossieId: string;
  lancamentos: LancamentoSessao[];
  selecionado: string;
  aoSelecionar: (id: string) => void;
}) {
  const conciliar = useConciliar(dossieId);
  const formulario = useRef<HTMLFormElement>(null);
  const [identificador, setIdentificador] = useState("");
  const [status, setStatus] = useState<StatusConciliacao | "">("");
  const [documento, setDocumento] = useState("");
  const [nota, setNota] = useState("");
  const [erros, setErros] = useState<Partial<Record<CamposConciliacao, string>>>({});
  const [registrada, setRegistrada] = useState<StatusConciliacao | null>(null);
  const apiErros = conciliar.isError ? errosPorCampo(problemaDe(conciliar.error)) : {};
  const erro = (campo: CamposConciliacao) => erros[campo] ?? apiErros[campo];
  const limpar = (campo: CamposConciliacao) => setErros((a) => ({ ...a, [campo]: undefined }));

  // sem lançamentos nesta página, o identificador é informado diretamente
  const escolha = lancamentos.length === 0 ? OUTRO : selecionado || "";
  const informarIdentificador = escolha === OUTRO;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setRegistrada(null);
    const novos: Partial<Record<CamposConciliacao, string>> = {};
    const lancamentoId = informarIdentificador ? identificador.trim() : escolha;
    if (!lancamentoId) novos.lancamento_id = "Selecione o lançamento a conciliar.";
    else if (!UUID.test(lancamentoId)) novos.lancamento_id = "Identificador de lançamento inválido.";
    if (!status) novos.status = "Selecione o resultado da conciliação.";
    const codigo = documento.trim();
    if (codigo && !DOCUMENTO_FEDERAL.test(codigo)) {
      novos.documento_financeiro = "O código do documento tem de 10 a 40 letras e números.";
    }
    setErros(novos);
    const primeiro = (["lancamento_id", "status", "documento_financeiro"] as const).find((c) => novos[c]);
    if (primeiro || !status) {
      const alvo =
        primeiro === "lancamento_id"
          ? document.getElementById(informarIdentificador ? "conciliacao-identificador" : "conciliacao-lancamento")
          : formulario.current?.querySelector<HTMLElement>(`[name="${primeiro ?? "status"}"]`);
      alvo?.focus();
      return;
    }
    conciliar.mutate(
      {
        lancamento_id: lancamentoId,
        status,
        documento_financeiro: codigo || null,
        nota: nota.trim() || null,
      },
      {
        onSuccess: () => {
          setRegistrada(status);
          setStatus("");
          setDocumento("");
          setNota("");
          setIdentificador("");
        },
      },
    );
  }

  return (
    <section aria-labelledby="conciliacao-form-titulo" className={classeCaixa}>
      <h2 id="conciliacao-form-titulo" className="flex items-center gap-2 text-base font-semibold">
        <Scale className="size-4 text-muted-foreground" aria-hidden="true" />
        Conciliar lançamento (manual)
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A conciliação é uma decisão humana registrada: confronta o lançamento local com o
        documento federal ou o extrato. Só créditos conciliados entram em “Créditos conciliados”.
      </p>
      <form ref={formulario} noValidate onSubmit={enviar} className="mt-4 space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          {lancamentos.length > 0 ? (
            <Campo id="conciliacao-lancamento" rotulo="Lançamento" erro={informarIdentificador ? undefined : erro("lancamento_id")}>
              {(controle) => (
                <Select
                  {...controle}
                  name="lancamento_id"
                  value={escolha}
                  onChange={(e) => {
                    aoSelecionar(e.target.value);
                    limpar("lancamento_id");
                  }}
                >
                  <option value="">Selecione…</option>
                  {lancamentos.map((l) => (
                    <option key={l.id} value={l.id}>
                      {`${formatarData(l.data)} · ${ROTULO_TIPO[l.tipo]} · ${formatarMoeda(l.valor)} · ${l.descricao}`}
                    </option>
                  ))}
                  <option value={OUTRO}>Outro lançamento (informar identificador)</option>
                </Select>
              )}
            </Campo>
          ) : null}
          {informarIdentificador ? (
            <Campo
              id="conciliacao-identificador"
              rotulo="Identificador do lançamento"
              erro={erro("lancamento_id")}
              descricao="Identificador devolvido pela API ao registrar o lançamento."
            >
              {(controle) => (
                <Input
                  {...controle}
                  name="lancamento_id"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={36}
                  className="font-mono"
                  value={identificador}
                  onChange={(e) => {
                    setIdentificador(e.target.value);
                    limpar("lancamento_id");
                  }}
                />
              )}
            </Campo>
          ) : null}
        </div>
        <GrupoRadio
          id="conciliacao-status"
          nome="status"
          legenda="Resultado"
          colunas={2}
          valor={status}
          erro={erro("status")}
          opcoes={[
            {
              valor: "conciliado",
              rotulo: "Conciliado",
              descricao: "O lançamento corresponde ao documento federal ou ao extrato.",
            },
            {
              valor: "divergente",
              rotulo: "Divergente",
              descricao: "Há diferença de valor, data ou favorecido; descreva na nota.",
            },
          ]}
          aoAlterar={(novo) => {
            setStatus(novo);
            limpar("status");
          }}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <Campo
            id="conciliacao-documento"
            rotulo="Documento financeiro federal (opcional)"
            erro={erro("documento_financeiro")}
            descricao="Código do empenho, liquidação ou pagamento (10 a 40 letras e números)."
          >
            {(controle) => (
              <Input
                {...controle}
                name="documento_financeiro"
                autoComplete="off"
                spellCheck={false}
                maxLength={40}
                className="font-mono uppercase"
                value={documento}
                onChange={(e) => {
                  setDocumento(e.target.value);
                  limpar("documento_financeiro");
                }}
              />
            )}
          </Campo>
          <Campo id="conciliacao-nota" rotulo="Nota (opcional)" erro={erro("nota")}>
            {(controle) => (
              <Textarea
                {...controle}
                name="nota"
                rows={2}
                maxLength={1000}
                value={nota}
                onChange={(e) => setNota(e.target.value)}
              />
            )}
          </Campo>
        </div>
        <AlertaProblema problema={conciliar.isError ? problemaDe(conciliar.error) : null} />
        {registrada ? (
          <Alert variant="sucesso" titulo="Conciliação registrada">
            Resultado: {registrada === "conciliado" ? "Conciliado" : "Divergente"}. Os totais do
            relatório foram atualizados.
          </Alert>
        ) : null}
        <Button type="submit" carregando={conciliar.isPending}>
          {conciliar.isPending ? "Registrando…" : "Registrar conciliação"}
        </Button>
      </form>
    </section>
  );
}
