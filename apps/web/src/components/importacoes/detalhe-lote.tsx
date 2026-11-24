"use client";

import { ArrowLeft, ClipboardCheck, FileWarning, ListChecks } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { HashVerificavel } from "@/components/dados/hash";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { podeEnviarImportacoes, podeRevisarImportacoes, useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { GrupoRadio } from "@/components/ui/grupo-radio";
import { Select } from "@/components/ui/select";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { Campo } from "@/components/ui/text-field";
import { Textarea } from "@/components/ui/textarea";
import { ErroApi, problemaDe } from "@/lib/api";
import { useIntegracoes } from "@/lib/consultas";
import { formatarInstante, formatarInteiro, NAO_INFORMADO } from "@/lib/formatacao";
import {
  useLote,
  useMapearLote,
  useRevisarLote,
  type DecisaoRevisao,
  type LinhaProblema,
  type RelatorioLote,
} from "@/lib/importacoes";
import {
  descreverStatusLote,
  descreverTipoCampo,
  lerCamposDoModelo,
  lotePodeMapear,
  lotePodeRevisar,
  rotuloCampo,
  rotuloModelo,
  validarMapeamento,
} from "@/lib/modelos-importacao";

import { AvisoImportacao } from "./lista-importacoes";
import { StatusLote } from "./rotulos";

const VOLTAR = "/integracoes/importacoes";

function Item({ termo, children }: { termo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{termo}</dt>
      <dd className="mt-1.5 break-words text-sm">{children}</dd>
    </div>
  );
}

function Etapa({
  numero,
  titulo,
  id,
  children,
}: {
  numero: number;
  titulo: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="space-y-4 rounded-md border bg-surface p-4 sm:p-5">
      <h2 id={id} className="flex items-center gap-2 text-base font-semibold leading-6">
        <span
          aria-hidden="true"
          className="inline-flex size-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
        >
          {numero}
        </span>
        <span>
          <span className="sr-only">Etapa {numero}: </span>
          {titulo}
        </span>
      </h2>
      {children}
    </section>
  );
}

/**
 * Lote de importação (GET /api/v1/importacoes/{id}): mapeamento de colunas (PUT .../mapeamento),
 * relatório de validação com erros por campo e duplicidades, e revisão humana com nota
 * (POST .../revisao). Leitores só consultam; a revisão exige a administração da organização.
 */
export function DetalheLote({ id }: { id: string }) {
  const sessao = useSessaoAtiva();
  const enviar = podeEnviarImportacoes(sessao);
  const revisar = podeRevisarImportacoes(sessao);
  const consulta = useLote(id);
  const integracoes = useIntegracoes();

  if (consulta.isPending) {
    return (
      <div role="status" className="space-y-4">
        <span className="sr-only">Carregando o lote de importação…</span>
        <CarregandoBloco />
        <CarregandoBloco />
      </div>
    );
  }
  if (consulta.isError && !consulta.data) {
    const naoEncontrado =
      consulta.error instanceof ErroApi && (consulta.error.status === 404 || consulta.error.status === 422);
    return naoEncontrado ? (
      <div className="space-y-6">
        <CabecalhoPagina secao="Importações oficiais" titulo="Lote não encontrado" />
        <EstadoVazio
          icone={FileWarning}
          titulo="Lote não encontrado"
          acao={
            <Link href={VOLTAR} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <ArrowLeft aria-hidden="true" />
              Voltar às importações
            </Link>
          }
        >
          <p>O lote não existe ou pertence a outra organização.</p>
        </EstadoVazio>
      </div>
    ) : (
      <EstadoErro erro={consulta.error} aoTentarNovamente={() => consulta.refetch()} tentando={consulta.isFetching} />
    );
  }

  const lote = consulta.data;
  const fonte = integracoes.data?.find((f) => f.codigo === lote.fonte);

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Importações oficiais"
        titulo={<span className="break-all">{lote.arquivo}</span>}
        descricao={
          <>
            {rotuloModelo(lote.modelo)} · fonte {fonte?.nome ?? lote.fonte}
          </>
        }
        acoes={
          <Link href={VOLTAR} className={buttonVariants({ variant: "secondary" })}>
            <ArrowLeft aria-hidden="true" />
            Importações
          </Link>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <StatusLote status={lote.status} />
        <p className="text-sm text-muted-foreground">{descreverStatusLote(lote.status)}</p>
      </div>
      <AvisoImportacao />

      <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-4">
        <Item termo="Fonte oficial">{fonte?.nome ?? lote.fonte}</Item>
        <Item termo="Recebido em">
          <time dateTime={lote.criado_em}>{formatarInstante(lote.criado_em)}</time>
        </Item>
        <Item termo="SHA-256 do arquivo">
          <HashVerificavel hash={lote.sha256} descricao={`do arquivo ${lote.arquivo}`} caracteres={16} />
        </Item>
        <Item termo="Leitura">
          {formatarInteiro(lote.linhas)} {lote.linhas === 1 ? "linha" : "linhas"} ·{" "}
          {formatarInteiro(lote.colunas.length)} colunas · codificação {lote.codificacao}
        </Item>
      </dl>

      <Etapa numero={1} titulo="Mapeamento de colunas" id="lote-mapeamento">
        {enviar && lotePodeMapear(lote.status) ? (
          <FormularioMapeamento key={lote.id} lote={lote} />
        ) : (
          <MapeamentoSomenteLeitura lote={lote} motivo={enviar ? "revisado" : "permissao"} />
        )}
      </Etapa>

      <Etapa numero={2} titulo="Relatório de validação" id="lote-validacao">
        <RelatorioValidacao lote={lote} />
      </Etapa>

      <Etapa numero={3} titulo="Revisão humana" id="lote-revisao">
        <Revisao lote={lote} podeRevisar={revisar} />
      </Etapa>

      <NotaFonte
        fonte={`arquivo oficial enviado pela organização — ${fonte?.nome ?? lote.fonte}`}
        atualizadoEm={lote.criado_em}
        rotuloAtualizacao="Recebido em"
        cobertura={`${formatarInteiro(lote.linhas)} linhas deste arquivo, em área de preparação`}
        documentacao={fonte?.documentacao}
      />
    </div>
  );
}

// ------------------------------------------------------------------ 1. mapeamento

function FormularioMapeamento({ lote }: { lote: RelatorioLote }) {
  const mapear = useMapearLote(lote.id);
  const campos = useMemo(() => lerCamposDoModelo(lote.campos_do_modelo), [lote.campos_do_modelo]);
  const [escolhas, setEscolhas] = useState<Record<string, string>>(() => ({ ...(lote.mapeamento ?? {}) }));
  const [erros, setErros] = useState<Record<string, string>>({});
  const idCampo = (campo: string) => `mapeamento-${campo}`;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarMapeamento(campos, lote.colunas, escolhas);
    setErros(resultado.erros);
    const primeiro = campos.find(([campo]) => resultado.erros[campo]);
    if (primeiro) {
      document.getElementById(idCampo(primeiro[0]))?.focus();
      return;
    }
    mapear.mutate(resultado.mapeamento);
  }

  return (
    <form noValidate onSubmit={enviar} className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">
        Escolha a coluna do arquivo que corresponde a cada campo do modelo. O layout do arquivo não
        é presumido; campos opcionais podem ficar sem coluna. Validar de novo substitui o relatório.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {campos.map(([campo, { tipo, obrigatorio }]) => (
          <Campo
            key={campo}
            id={idCampo(campo)}
            rotulo={`${rotuloCampo(campo)}${obrigatorio ? " (obrigatório)" : " (opcional)"}`}
            erro={erros[campo]}
            descricao={descreverTipoCampo(tipo)}
          >
            {(controle) => (
              <Select
                {...controle}
                name={campo}
                value={escolhas[campo] ?? ""}
                disabled={mapear.isPending}
                onChange={(e) => {
                  const valor = e.target.value;
                  setEscolhas((atuais) => ({ ...atuais, [campo]: valor }));
                  if (erros[campo]) setErros((atuais) => ({ ...atuais, [campo]: "" }));
                }}
              >
                <option value="">{obrigatorio ? "Escolha a coluna" : "Não mapear"}</option>
                {lote.colunas.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
        ))}
      </div>
      <AlertaProblema problema={mapear.isError ? problemaDe(mapear.error) : null} />
      {mapear.isSuccess ? (
        <Alert variant={mapear.data.erros > 0 ? "aviso" : "sucesso"} titulo="Validação concluída">
          {formatarInteiro(mapear.data.linhas)} linhas validadas · {formatarInteiro(mapear.data.erros)} com erro ·{" "}
          {formatarInteiro(mapear.data.duplicadas)} duplicadas. Veja o relatório abaixo.
        </Alert>
      ) : null}
      <Button type="submit" carregando={mapear.isPending}>
        {mapear.isPending ? null : <ListChecks aria-hidden="true" />}
        {mapear.isPending ? "Validando…" : "Validar mapeamento"}
      </Button>
    </form>
  );
}

function MapeamentoSomenteLeitura({
  lote,
  motivo,
}: {
  lote: RelatorioLote;
  motivo: "revisado" | "permissao";
}) {
  const entradas = Object.entries(lote.mapeamento ?? {});
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {motivo === "permissao"
          ? "Seu papel permite consultar o mapeamento, mas não alterá-lo."
          : "O lote já foi revisado: o mapeamento não pode mais ser alterado. Para corrigir, envie um novo arquivo."}
      </p>
      {entradas.length === 0 ? (
        <p className="text-sm">Ainda não mapeado.</p>
      ) : (
        <dl className="grid gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-2 xl:grid-cols-3">
          {entradas.map(([campo, coluna]) => (
            <Item key={campo} termo={rotuloCampo(campo)}>
              Coluna “{coluna}”
            </Item>
          ))}
        </dl>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ 2. relatório

const colunaProblema = criarColunas<LinhaProblema>();

function colunasProblemas(mapeamento: Record<string, string> | null): ColunasTabela<LinhaProblema> {
  const mapeados = Object.entries(mapeamento ?? {});
  return [
    colunaProblema.accessor("linha", {
      header: "Linha do arquivo",
      meta: { cabecalhoDaLinha: true, numerico: true },
      cell: (info) => formatarInteiro(info.getValue()),
    }),
    colunaProblema.accessor("erros", {
      header: "Problemas",
      meta: { classe: "min-w-64" },
      cell: (info) => {
        const linha = info.row.original;
        return (
          <span className="block space-y-1">
            {linha.erros.length > 0 ? (
              <ul className="space-y-0.5">
                {linha.erros.map((erro, indice) => (
                  <li key={`${erro.campo ?? ""}-${indice}`} className="text-sm">
                    <span className="font-medium">{rotuloCampo(erro.campo ?? "campo")}:</span>{" "}
                    {erro.mensagem ?? "valor inválido"}
                  </li>
                ))}
              </ul>
            ) : null}
            {linha.duplicada ? (
              <Badge variant="aviso">Duplicada (mesma chave já presente no lote ou em lote aprovado)</Badge>
            ) : null}
          </span>
        );
      },
    }),
    colunaProblema.accessor("dados", {
      header: "Valores da linha (colunas mapeadas)",
      meta: { classe: "min-w-72" },
      cell: (info) => {
        const dados = info.getValue();
        if (mapeados.length === 0) return <span className="text-muted-foreground">{NAO_INFORMADO}</span>;
        return (
          <dl className="space-y-0.5 text-xs">
            {mapeados.map(([campo, coluna]) => {
              const valor = dados[coluna];
              return (
                <div key={campo} className="flex flex-wrap gap-x-1">
                  <dt className="text-muted-foreground">{coluna}:</dt>
                  <dd className="break-all">
                    {typeof valor === "string" && valor ? valor : <span className="text-muted-foreground">vazio</span>}
                  </dd>
                </div>
              );
            })}
          </dl>
        );
      },
    }),
  ];
}

function RelatorioValidacao({ lote }: { lote: RelatorioLote }) {
  const colunas = useMemo(() => colunasProblemas(lote.mapeamento), [lote.mapeamento]);
  if (lote.status === "recebido") {
    return (
      <p className="text-sm text-muted-foreground">
        O relatório é gerado ao validar o mapeamento de colunas (etapa 1).
      </p>
    );
  }
  const porCampo = new Map<string, number>();
  for (const linha of lote.amostra_problemas) {
    for (const erro of linha.erros) {
      const campo = erro.campo ?? "campo";
      porCampo.set(campo, (porCampo.get(campo) ?? 0) + 1);
    }
  }
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-md border bg-border">
        <Item termo="Linhas">{formatarInteiro(lote.linhas)}</Item>
        <Item termo="Com erro">{formatarInteiro(lote.erros)}</Item>
        <Item termo="Duplicadas">{formatarInteiro(lote.duplicadas)}</Item>
      </dl>
      {lote.erros === 0 && lote.duplicadas === 0 ? (
        <Alert variant="sucesso" titulo="Nenhum problema encontrado">
          Todas as linhas passaram na validação do modelo e não há duplicidades.
        </Alert>
      ) : (
        <>
          {porCampo.size > 0 ? (
            <div className="space-y-1">
              <h3 className="text-sm font-semibold">Erros por campo (nas linhas exibidas)</h3>
              <ul className="flex flex-wrap gap-2">
                {[...porCampo.entries()].map(([campo, total]) => (
                  <li key={campo}>
                    <Badge variant="aviso">
                      {rotuloCampo(campo)}: {formatarInteiro(total)}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <TabelaDados
            colunas={colunas}
            dados={lote.amostra_problemas}
            idDaLinha={(linha) => String(linha.linha)}
            legenda={`Linhas com erro ou duplicadas (até 50, na ordem do arquivo): ${formatarInteiro(lote.amostra_problemas.length)} exibidas de ${formatarInteiro(lote.erros)} com erro e ${formatarInteiro(lote.duplicadas)} duplicadas. A linha 1 é o cabeçalho.`}
            rotuloRegiao="Tabela de linhas com problema (role horizontalmente para ver todas as colunas)"
          />
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ 3. revisão

function Revisao({ lote, podeRevisar }: { lote: RelatorioLote; podeRevisar: boolean }) {
  if (lote.status === "aprovado" || lote.status === "rejeitado") {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <StatusLote status={lote.status} />
          <span className="text-sm text-muted-foreground">
            {lote.revisado_em ? (
              <>
                em <time dateTime={lote.revisado_em}>{formatarInstante(lote.revisado_em)}</time> (horário de Brasília)
              </>
            ) : (
              "data da revisão não informada"
            )}
          </span>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Nota da revisão</p>
          <p className="mt-1 whitespace-pre-line break-words text-sm">{lote.nota_revisao ?? "Sem nota registrada."}</p>
        </div>
      </div>
    );
  }
  if (!podeRevisar) {
    return (
      <p className="text-sm text-muted-foreground">
        A aprovação ou rejeição é feita pela administração da organização, depois da validação.
      </p>
    );
  }
  if (!lotePodeRevisar(lote.status)) {
    return (
      <p className="text-sm text-muted-foreground">
        Mapeie e valide o lote antes da revisão (etapa 1).
      </p>
    );
  }
  return <FormularioRevisao lote={lote} />;
}

function FormularioRevisao({ lote }: { lote: RelatorioLote }) {
  const revisar = useRevisarLote(lote.id);
  const comErros = lote.erros > 0;
  const [decisao, setDecisao] = useState<DecisaoRevisao | "">(comErros ? "rejeitar" : "");
  const [nota, setNota] = useState("");
  const [erros, setErros] = useState<{ decisao?: string; nota?: string }>({});

  const opcoes = [
    ...(comErros
      ? []
      : [
          {
            valor: "aprovar" as const,
            rotulo: "Aprovar o lote",
            descricao: `Confirma a conferência das ${formatarInteiro(lote.linhas)} linhas${lote.duplicadas > 0 ? ` (inclui ${formatarInteiro(lote.duplicadas)} duplicadas)` : ""}. Nada é publicado automaticamente.`,
          },
        ]),
    {
      valor: "rejeitar" as const,
      rotulo: "Rejeitar o lote",
      descricao: "Registra a recusa com a nota; para corrigir, envie um novo arquivo.",
    },
  ];

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const novos: { decisao?: string; nota?: string } = {};
    if (!decisao) novos.decisao = "Escolha aprovar ou rejeitar.";
    const texto = nota.trim();
    if (texto.length < 3) novos.nota = "Registre uma nota com ao menos 3 caracteres.";
    else if (texto.length > 2000) novos.nota = "Use no máximo 2.000 caracteres.";
    setErros(novos);
    if (novos.decisao) {
      document.getElementById(`revisao-decisao-${opcoes[0]?.valor ?? "rejeitar"}`)?.focus();
      return;
    }
    if (novos.nota) {
      document.getElementById("revisao-nota")?.focus();
      return;
    }
    if (decisao) revisar.mutate({ decisao, nota: texto });
  }

  return (
    <form noValidate onSubmit={enviar} className="space-y-4">
      {comErros ? (
        <Alert variant="aviso" titulo="Aprovação indisponível">
          O lote tem {formatarInteiro(lote.erros)} {lote.erros === 1 ? "linha" : "linhas"} com erro: lotes com erro não
          podem ser aprovados. Corrija o arquivo e envie de novo, ou rejeite este lote.
        </Alert>
      ) : null}
      <GrupoRadio
        id="revisao-decisao"
        nome="decisao"
        legenda="Decisão"
        opcoes={opcoes}
        valor={decisao}
        aoAlterar={(valor) => {
          setDecisao(valor);
          setErros((atuais) => ({ ...atuais, decisao: undefined }));
        }}
        erro={erros.decisao}
        colunas={2}
      />
      <Campo
        id="revisao-nota"
        rotulo="Nota da revisão"
        erro={erros.nota}
        descricao="Obrigatória: o que foi conferido e o motivo da decisão (até 2.000 caracteres)."
      >
        {(controle) => (
          <Textarea
            {...controle}
            name="nota"
            value={nota}
            maxLength={2000}
            onChange={(e) => {
              setNota(e.target.value);
              if (erros.nota) setErros((atuais) => ({ ...atuais, nota: undefined }));
            }}
          />
        )}
      </Campo>
      <p className="text-xs text-muted-foreground">
        A decisão é definitiva para este lote e fica registrada na trilha de auditoria.
      </p>
      <AlertaProblema problema={revisar.isError ? problemaDe(revisar.error) : null} />
      <Button type="submit" carregando={revisar.isPending}>
        {revisar.isPending ? null : <ClipboardCheck aria-hidden="true" />}
        {revisar.isPending ? "Registrando…" : "Registrar revisão"}
      </Button>
    </form>
  );
}
