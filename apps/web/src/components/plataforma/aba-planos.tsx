"use client";

import { Layers, Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";

import { CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialogo, RodapeDialogo } from "@/components/ui/dialogo";
import { FieldError } from "@/components/ui/field-error";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { TextField } from "@/components/ui/text-field";
import { AlertaProblema } from "@/components/auth/estados";
import { problemaDe } from "@/lib/api";
import { formatarInteiro, formatarMoeda, formatarUsd } from "@/lib/formatacao";
import { usePlanosAdmin, useSalvarPlano, type PlanoAdmin } from "@/lib/plataforma";
import { decimalParaCampo } from "@/lib/regras-ia";
import { validarPlano, type BrutosPlano } from "@/lib/regras-saas";

const coluna = criarColunas<PlanoAdmin>();

function colunas(aoEditar: (p: PlanoAdmin) => void): ColunasTabela<PlanoAdmin> {
  return [
    coluna.accessor("nome", {
      header: "Plano",
      meta: { cabecalhoDaLinha: true, classe: "min-w-44" },
      cell: (info) => {
        const p = info.row.original;
        return (
          <span className="block">
            <span className="block font-medium">{p.nome}</span>
            <code className="text-xs text-muted-foreground">{p.codigo}</code>
            {p.descricao ? <span className="block text-xs text-muted-foreground">{p.descricao}</span> : null}
          </span>
        );
      },
    }),
    coluna.accessor("ativo", {
      header: "Situação",
      cell: (info) => (info.getValue() === false ? <Badge>Inativo</Badge> : <Badge variant="sucesso">Ativo</Badge>),
    }),
    coluna.accessor("preco_mensal_brl", {
      header: "Preço mensal (BRL)",
      meta: { numerico: true, classe: "whitespace-nowrap" },
      cell: (info) => (info.getValue() ? formatarMoeda(info.getValue()) : <span className="text-muted-foreground">Em contrato</span>),
    }),
    coluna.accessor("max_membros", { header: "Membros", meta: { numerico: true }, cell: (i) => formatarInteiro(i.getValue()) }),
    coluna.accessor("max_dossies", { header: "Dossiês", meta: { numerico: true }, cell: (i) => formatarInteiro(i.getValue()) }),
    coluna.accessor("max_armazenamento_mb", {
      header: "Armazenamento (MB)",
      meta: { numerico: true },
      cell: (i) => formatarInteiro(i.getValue()),
    }),
    coluna.accessor("max_assinaturas_alerta", {
      header: "Assinaturas de alerta",
      meta: { numerico: true },
      cell: (i) => formatarInteiro(i.getValue()),
    }),
    coluna.accessor("max_orcamento_ia_usd", {
      header: "Orçamento de IA (US$/mês)",
      meta: { numerico: true, classe: "whitespace-nowrap" },
      cell: (i) => formatarUsd(i.getValue()),
    }),
    coluna.display({
      id: "acoes",
      header: "Ações",
      cell: (info) => (
        <Button variant="secondary" size="sm" onClick={() => aoEditar(info.row.original)} aria-label={`Editar o plano ${info.row.original.nome}`}>
          <Pencil aria-hidden="true" />
          Editar
        </Button>
      ),
    }),
  ];
}

const NOVO: BrutosPlano = {
  codigo: "",
  nome: "",
  descricao: "",
  max_membros: "",
  max_dossies: "",
  max_armazenamento_mb: "",
  max_assinaturas_alerta: "",
  max_orcamento_ia_usd: "",
  preco_mensal_brl: "",
  ativo: true,
};

function paraBrutos(p: PlanoAdmin): BrutosPlano {
  return {
    codigo: p.codigo,
    nome: p.nome,
    descricao: p.descricao ?? "",
    max_membros: String(p.max_membros),
    max_dossies: String(p.max_dossies),
    max_armazenamento_mb: String(p.max_armazenamento_mb),
    max_assinaturas_alerta: String(p.max_assinaturas_alerta),
    max_orcamento_ia_usd: decimalParaCampo(p.max_orcamento_ia_usd),
    preco_mensal_brl: decimalParaCampo(p.preco_mensal_brl),
    ativo: p.ativo !== false,
  };
}

/** Planos comerciais (GET/PUT /admin/planos): limites aplicados pelo banco a todas as organizações do plano. */
export function AbaPlanos() {
  const planos = usePlanosAdmin();
  const [editando, setEditando] = useState<{ plano: PlanoAdmin | null } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const definicao = useMemo(() => colunas((plano) => setEditando({ plano })), []);

  if (planos.isPending) return <CarregandoTabela rotulo="Carregando os planos…" colunas={8} linhas={3} />;
  if (planos.isError && !planos.data) {
    return <EstadoErro erro={planos.error} aoTentarNovamente={() => planos.refetch()} tentando={planos.isFetching} />;
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm leading-6 text-muted-foreground">
          Limites aplicados pelo banco de dados. Preço em reais (vazio = definido em contrato); orçamento de IA em dólares.
        </p>
        <Button
          onClick={() => {
            setAviso(null);
            setEditando({ plano: null });
          }}
        >
          <Plus aria-hidden="true" />
          Novo plano
        </Button>
      </div>
      {aviso ? (
        <Alert variant="sucesso" titulo="Plano salvo">
          {aviso}
        </Alert>
      ) : null}
      {planos.data.length === 0 ? (
        <EstadoVazio icone={Layers} titulo="Nenhum plano cadastrado" />
      ) : (
        <TabelaDados
          colunas={definicao}
          dados={planos.data}
          idDaLinha={(p) => p.codigo}
          legenda="Planos comerciais e limites"
          rotuloRegiao="Tabela de planos"
        />
      )}
      <Dialogo
        aberto={editando !== null}
        aoFechar={() => setEditando(null)}
        titulo={editando?.plano ? `Editar plano “${editando.plano.nome}”` : "Novo plano"}
        descricao="Os limites valem imediatamente para todas as organizações no plano."
        posicao="direita"
      >
        {editando ? (
          <FormularioPlano
            key={editando.plano?.codigo ?? "novo"}
            plano={editando.plano}
            aoSalvar={(p) => {
              setEditando(null);
              setAviso(`Plano “${p.nome}” (${p.codigo}) salvo.`);
            }}
            aoCancelar={() => setEditando(null)}
          />
        ) : null}
      </Dialogo>
    </div>
  );
}

function FormularioPlano({
  plano,
  aoSalvar,
  aoCancelar,
}: {
  plano: PlanoAdmin | null;
  aoSalvar: (p: PlanoAdmin) => void;
  aoCancelar: () => void;
}) {
  const salvar = useSalvarPlano();
  const [brutos, setBrutos] = useState<BrutosPlano>(() => (plano ? paraBrutos(plano) : NOVO));
  const [erros, setErros] = useState<Partial<Record<keyof BrutosPlano, string>>>({});
  const [ciente, setCiente] = useState(false);
  const [erroCiente, setErroCiente] = useState<string | undefined>();

  function alterar<K extends keyof BrutosPlano>(campo: K, valor: BrutosPlano[K]) {
    setBrutos((a) => ({ ...a, [campo]: valor }));
    if (erros[campo]) setErros((a) => ({ ...a, [campo]: undefined }));
  }

  const campo = (nome: Exclude<keyof BrutosPlano, "ativo">, rotulo: string, extra: { descricao?: string; inputMode?: "numeric" | "decimal" } = {}) => (
    <TextField
      id={`plano-${nome}`}
      rotulo={rotulo}
      value={brutos[nome]}
      erro={erros[nome]}
      descricao={extra.descricao}
      inputMode={extra.inputMode}
      readOnly={nome === "codigo" && plano !== null}
      onChange={(e) => alterar(nome, e.target.value)}
    />
  );

  return (
    <form
      noValidate
      className="space-y-4 p-4 sm:p-5"
      onSubmit={(evento) => {
        evento.preventDefault();
        const resultado = validarPlano(brutos);
        setErros(resultado.erros);
        const exigeCiente = plano !== null && !ciente;
        setErroCiente(exigeCiente ? "Confirme que entendeu o efeito sobre as organizações do plano." : undefined);
        if (!resultado.dados) {
          const primeiro = Object.keys(resultado.erros)[0];
          if (primeiro) document.getElementById(`plano-${primeiro}`)?.focus();
          return;
        }
        if (exigeCiente) {
          document.getElementById("plano-ciente")?.focus();
          return;
        }
        salvar.mutate(resultado.dados, { onSuccess: aoSalvar });
      }}
    >
      {campo("codigo", "Código", { descricao: plano ? "O código não muda depois de criado." : "3 a 31 caracteres: a-z, 0-9 e _, começando por letra." })}
      {campo("nome", "Nome")}
      {campo("descricao", "Descrição (opcional)")}
      <div className="grid gap-4 sm:grid-cols-2">
        {campo("max_membros", "Máximo de membros", { inputMode: "numeric" })}
        {campo("max_dossies", "Máximo de dossiês", { inputMode: "numeric" })}
        {campo("max_armazenamento_mb", "Armazenamento (MB)", { inputMode: "numeric" })}
        {campo("max_assinaturas_alerta", "Assinaturas de alerta", { inputMode: "numeric" })}
        {campo("max_orcamento_ia_usd", "Orçamento de IA (US$ por mês)", { inputMode: "decimal", descricao: "Formato 50,00." })}
        {campo("preco_mensal_brl", "Preço mensal (R$, opcional)", { inputMode: "decimal", descricao: "Vazio = definido em contrato." })}
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-[var(--primary)]"
          checked={brutos.ativo}
          onChange={(e) => alterar("ativo", e.target.checked)}
        />
        Plano ativo (disponível para novas adesões e mudanças)
      </label>
      {plano ? (
        <div className="space-y-1">
          <label className="flex items-start gap-3 text-sm leading-6">
            <input
              id="plano-ciente"
              type="checkbox"
              className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
              checked={ciente}
              aria-invalid={erroCiente ? true : undefined}
              aria-describedby={erroCiente ? "plano-ciente-erro" : undefined}
              onChange={(e) => {
                setCiente(e.target.checked);
                setErroCiente(undefined);
              }}
            />
            Entendo que os novos limites valem imediatamente para todas as organizações neste plano.
          </label>
          <FieldError id="plano-ciente-erro">{erroCiente}</FieldError>
        </div>
      ) : null}
      <AlertaProblema problema={salvar.isError ? problemaDe(salvar.error) : null} />
      <RodapeDialogo className="-mx-4 -mb-4 px-4 sm:-mx-5 sm:-mb-5 sm:px-5">
        <Button variant="secondary" onClick={aoCancelar}>
          Cancelar
        </Button>
        <Button type="submit" carregando={salvar.isPending}>
          {salvar.isPending ? "Salvando…" : "Salvar plano"}
        </Button>
      </RodapeDialogo>
    </form>
  );
}
