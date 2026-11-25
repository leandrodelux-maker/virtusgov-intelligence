"use client";

import { Ban, CircleCheck, FilePlus2, Power, ReceiptText, Repeat } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { ResumoAssinatura, SituacaoEncerramento } from "@/components/configuracoes/resumo-assinatura";
import { SeloSituacao } from "@/components/configuracoes/rotulos";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogoConfirmacao } from "@/components/ui/dialogo-confirmacao";
import { Select } from "@/components/ui/select";
import { Campo, TextField } from "@/components/ui/text-field";
import { Textarea } from "@/components/ui/textarea";
import { problemaDe } from "@/lib/api";
import { formatarData, formatarInstante, formatarMesAno, formatarMoeda, hojeEmBrasilia } from "@/lib/formatacao";
import {
  useAssinaturasAdmin,
  useBaixarFatura,
  useEncerrarOrganizacao,
  useFaturasOrganizacaoAdmin,
  useLancarFatura,
  useMudarPlano,
  usePlanosAdmin,
  useStatusOrganizacao,
  type AssinaturaAdmin,
  type FaturaAdmin,
  type OrganizacaoAdmin,
} from "@/lib/plataforma";
import {
  descreverSituacaoCobranca,
  descreverStatusFatura,
  itensDeUso,
  OPCOES_SITUACAO_COBRANCA,
  validarFatura,
  validarMotivo,
  type CorpoFatura,
  type SituacaoCobranca,
} from "@/lib/regras-saas";

function Bloco({ id, titulo, descricao, children }: { id: string; titulo: string; descricao?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3 border-t pt-5">
      <div className="space-y-1">
        <h3 id={id} className="text-base font-semibold">
          {titulo}
        </h3>
        {descricao ? <div className="text-sm leading-6 text-muted-foreground">{descricao}</div> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * Gestão de uma organização pela plataforma: plano e uso, mudança de plano (motivo obrigatório),
 * suspensão/reativação, faturas manuais em BRL e execução do encerramento solicitado — cada ação
 * com confirmação explícita.
 */
export function GerenciarOrganizacao({ organizacao }: { organizacao: OrganizacaoAdmin }) {
  const [assinatura] = useAssinaturasAdmin([organizacao.id]);

  if (!assinatura || assinatura.isPending) return <CarregandoBloco rotulo="Carregando plano e uso…" className="m-5" />;
  if (assinatura.isError && !assinatura.data) {
    return (
      <div className="p-5">
        <EstadoErro erro={assinatura.error} aoTentarNovamente={() => assinatura.refetch()} tentando={assinatura.isFetching} />
      </div>
    );
  }
  const dados = assinatura.data;
  const encerrada = dados.status_organizacao === "encerrada" || Boolean(dados.encerrada_em);
  return (
    <div className="space-y-6 p-4 sm:p-5">
      <ResumoAssinatura assinatura={dados} nivelTitulo={3} compacto />
      {encerrada ? null : (
        <>
          <MudarPlano organizacao={organizacao} assinatura={dados} />
          <SituacaoOrganizacao organizacao={organizacao} assinatura={dados} />
        </>
      )}
      <Faturas organizacao={organizacao} />
      <Encerramento organizacao={organizacao} assinatura={dados} />
    </div>
  );
}

// ------------------------------------------------------------------ plano

function MudarPlano({ organizacao, assinatura }: { organizacao: OrganizacaoAdmin; assinatura: AssinaturaAdmin }) {
  const planos = usePlanosAdmin();
  const mudar = useMudarPlano();
  const [plano, setPlano] = useState(assinatura.plano.codigo);
  const [cobranca, setCobranca] = useState<SituacaoCobranca | "">("");
  const [motivo, setMotivo] = useState("");
  const [erroMotivo, setErroMotivo] = useState<string | undefined>();
  const [confirmando, setConfirmando] = useState(false);
  const novo = planos.data?.find((p) => p.codigo === plano);
  const excessos = novo ? itensDeUso(assinatura.uso, novo).filter((i) => i.acima) : [];
  const ativos = (planos.data ?? []).filter((p) => p.ativo !== false);

  function revisar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const erro = validarMotivo(motivo);
    setErroMotivo(erro);
    if (erro) {
      document.getElementById(`plano-motivo-${organizacao.id}`)?.focus();
      return;
    }
    mudar.reset();
    setConfirmando(true);
  }

  return (
    <Bloco
      id={`plano-${organizacao.id}`}
      titulo="Mudar plano"
      descricao="A mudança vale imediatamente, fica no histórico de planos e na auditoria da organização."
    >
      {mudar.isSuccess ? (
        <Alert variant="sucesso" titulo="Plano alterado">
          Plano atual: {mudar.data.plano.nome}. Situação de cobrança: {descreverSituacaoCobranca(mudar.data.situacao_cobranca).rotulo}.
        </Alert>
      ) : null}
      <form noValidate onSubmit={revisar} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo id={`plano-novo-${organizacao.id}`} rotulo="Novo plano">
            {(controle) => (
              <Select {...controle} value={plano} onChange={(e) => setPlano(e.target.value)} disabled={planos.isPending}>
                {ativos.length === 0 ? <option value={plano}>{assinatura.plano.nome}</option> : null}
                {ativos.map((p) => (
                  <option key={p.codigo} value={p.codigo}>
                    {p.nome} ({p.codigo}){p.codigo === assinatura.plano.codigo ? " — atual" : ""}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
          <Campo id={`plano-cobranca-${organizacao.id}`} rotulo="Situação de cobrança">
            {(controle) => (
              <Select {...controle} value={cobranca} onChange={(e) => setCobranca(e.target.value as SituacaoCobranca | "")}>
                <option value="">Manter a atual ({descreverSituacaoCobranca(assinatura.situacao_cobranca).rotulo})</option>
                {OPCOES_SITUACAO_COBRANCA.map((s) => (
                  <option key={s} value={s}>
                    {descreverSituacaoCobranca(s).rotulo}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
        </div>
        <Campo id={`plano-motivo-${organizacao.id}`} rotulo="Motivo (obrigatório)" erro={erroMotivo} descricao="3 a 500 caracteres.">
          {(controle) => (
            <Textarea
              {...controle}
              rows={2}
              maxLength={500}
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                if (erroMotivo) setErroMotivo(undefined);
              }}
            />
          )}
        </Campo>
        {excessos.length > 0 ? (
          <Alert variant="aviso" titulo="Com este plano, o uso atual ficará acima do limite">
            {excessos.map((e) => e.rotulo).join(", ")}. A mudança é permitida e registrada, mas novos registros desses
            tipos serão recusados.
          </Alert>
        ) : null}
        <Button type="submit" variant="secondary" disabled={plano === assinatura.plano.codigo && !cobranca}>
          <Repeat aria-hidden="true" />
          Revisar mudança…
        </Button>
      </form>
      <DialogoConfirmacao
        aberto={confirmando}
        aoFechar={() => setConfirmando(false)}
        titulo="Confirmar mudança de plano"
        descricao={organizacao.nome}
        rotuloConfirmar="Confirmar mudança"
        rotuloCarregando="Alterando…"
        carregando={mudar.isPending}
        problema={mudar.isError ? problemaDe(mudar.error) : null}
        aoConfirmar={() =>
          mudar.mutate(
            { organizacaoId: organizacao.id, plano, motivo: motivo.trim(), situacaoCobranca: cobranca || null },
            {
              onSuccess: () => {
                setConfirmando(false);
                setMotivo("");
                setCobranca("");
              },
            },
          )
        }
      >
        <p className="text-sm leading-6">
          De <strong>{assinatura.plano.nome}</strong> para <strong>{novo?.nome ?? plano}</strong>
          {cobranca ? `, com cobrança “${descreverSituacaoCobranca(cobranca).rotulo}”` : ""}.
        </p>
        <p className="text-sm leading-6 text-muted-foreground">Motivo: {motivo.trim()}</p>
      </DialogoConfirmacao>
    </Bloco>
  );
}

// ------------------------------------------------------------------ suspender/reativar

function SituacaoOrganizacao({ organizacao, assinatura }: { organizacao: OrganizacaoAdmin; assinatura: AssinaturaAdmin }) {
  const alterar = useStatusOrganizacao();
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const [aberto, setAberto] = useState(false);
  const suspensa = assinatura.status_organizacao === "suspensa";
  const destino = suspensa ? "ativa" : "suspensa";

  return (
    <Bloco
      id={`situacao-${organizacao.id}`}
      titulo={suspensa ? "Reativar organização" : "Suspender organização"}
      descricao={
        suspensa
          ? "A organização está suspensa: os membros não acessam os dados. Reativar devolve o acesso."
          : "Suspender bloqueia o acesso dos membros sem apagar nenhum dado; pode ser revertido."
      }
    >
      {alterar.isSuccess ? (
        <Alert variant="sucesso" titulo="Situação alterada">
          Situação atual: {alterar.data.status_organizacao === "ativa" ? "ativa" : "suspensa"}.
        </Alert>
      ) : null}
      <Button
        variant={suspensa ? "secondary" : "perigo"}
        onClick={() => {
          alterar.reset();
          setErro(undefined);
          setAberto(true);
        }}
      >
        {suspensa ? <Power aria-hidden="true" /> : <Ban aria-hidden="true" />}
        {suspensa ? "Reativar…" : "Suspender…"}
      </Button>
      <DialogoConfirmacao
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        titulo={suspensa ? "Reativar organização" : "Suspender organização"}
        descricao={organizacao.nome}
        rotuloConfirmar={suspensa ? "Reativar" : "Suspender"}
        rotuloCarregando="Alterando…"
        perigo={!suspensa}
        carregando={alterar.isPending}
        problema={alterar.isError ? problemaDe(alterar.error) : null}
        aoConfirmar={() => {
          const problema = validarMotivo(motivo);
          setErro(problema);
          if (problema) {
            document.getElementById(`situacao-motivo-${organizacao.id}`)?.focus();
            return;
          }
          alterar.mutate(
            { organizacaoId: organizacao.id, status: destino, motivo: motivo.trim() },
            {
              onSuccess: () => {
                setAberto(false);
                setMotivo("");
              },
            },
          );
        }}
      >
        <Campo id={`situacao-motivo-${organizacao.id}`} rotulo="Motivo (obrigatório)" erro={erro} descricao="Fica na auditoria da organização.">
          {(controle) => (
            <Textarea
              {...controle}
              data-foco-inicial
              rows={2}
              maxLength={500}
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                if (erro) setErro(undefined);
              }}
            />
          )}
        </Campo>
      </DialogoConfirmacao>
    </Bloco>
  );
}

// ------------------------------------------------------------------ faturas (BRL)

function Faturas({ organizacao }: { organizacao: OrganizacaoAdmin }) {
  const faturas = useFaturasOrganizacaoAdmin(organizacao.id);
  const lancar = useLancarFatura();
  const [brutos, setBrutos] = useState({ mes: "", valor: "", vencimento: "", observacao: "" });
  const [erros, setErros] = useState<Partial<Record<keyof typeof brutos, string>>>({});
  const [pendente, setPendente] = useState<CorpoFatura | null>(null);
  const [baixando, setBaixando] = useState<{ id: string; status: "paga" | "cancelada"; rotulo: string } | null>(null);
  const hoje = hojeEmBrasilia();
  const prefixo = `fatura-${organizacao.id}`;

  function alterar(campo: keyof typeof brutos, valor: string) {
    setBrutos((a) => ({ ...a, [campo]: valor }));
    if (erros[campo]) setErros((a) => ({ ...a, [campo]: undefined }));
  }

  function revisar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarFatura(brutos);
    setErros(resultado.erros);
    if (!resultado.dados) {
      const primeiro = (["mes", "valor", "vencimento", "observacao"] as const).find((c) => resultado.erros[c]);
      if (primeiro) document.getElementById(`${prefixo}-${primeiro}`)?.focus();
      return;
    }
    lancar.reset();
    setPendente(resultado.dados);
  }

  let lista: ReactNode;
  if (faturas.isPending) {
    lista = <CarregandoBloco rotulo="Carregando as faturas…" />;
  } else if (faturas.isError && !faturas.data) {
    lista = <EstadoErro erro={faturas.error} aoTentarNovamente={() => faturas.refetch()} tentando={faturas.isFetching} />;
  } else if (faturas.data.length === 0) {
    lista = (
      <EstadoVazio icone={ReceiptText} titulo="Nenhuma fatura lançada">
        <p>As faturas lançadas para esta organização aparecem aqui, com valor, vencimento e situação.</p>
      </EstadoVazio>
    );
  } else {
    lista = (
      <ul aria-label={`Faturas de ${organizacao.nome}`} className="divide-y rounded-md border">
        {faturas.data.map((f) => {
          const mes = formatarMesAno(f.mes_referencia);
          return (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm">
              <span className="min-w-0 space-y-0.5">
                <span className="block font-medium">
                  {mes} · {formatarMoeda(f.valor_brl)} · vence {formatarData(f.vencimento)}
                </span>
                {f.paga_em ? (
                  <span className="block text-xs text-muted-foreground">
                    Paga em <time dateTime={f.paga_em}>{formatarInstante(f.paga_em)}</time>
                    {f.referencia_pagamento ? ` · Ref.: ${f.referencia_pagamento}` : ""}
                  </span>
                ) : null}
                {f.observacao ? <span className="block break-words text-xs text-muted-foreground">{f.observacao}</span> : null}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <SeloSituacao descricao={descreverStatusFatura(f, hoje)} />
                {f.status === "aberta" ? (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setBaixando({ id: f.id, status: "paga", rotulo: `fatura de ${mes}` })}
                      aria-label={`Registrar pagamento da fatura de ${mes}`}
                    >
                      <CircleCheck aria-hidden="true" />
                      Registrar pagamento
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setBaixando({ id: f.id, status: "cancelada", rotulo: `fatura de ${mes}` })}
                      aria-label={`Cancelar a fatura de ${mes}`}
                    >
                      Cancelar
                    </Button>
                  </>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Bloco
      id={`${prefixo}-titulo`}
      titulo="Faturas manuais (BRL)"
      descricao="Lançamento e baixa manuais, em reais; vencimentos pela data de Brasília. A lista mostra as faturas da organização (até 120, mais recentes primeiro)."
    >
      {lista}
      <form noValidate onSubmit={revisar} className="space-y-4">
        <h4 className="text-sm font-semibold">Lançar fatura</h4>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            id={`${prefixo}-mes`}
            rotulo="Mês de referência"
            type="month"
            value={brutos.mes}
            erro={erros.mes}
            onChange={(e) => alterar("mes", e.target.value)}
          />
          <TextField
            id={`${prefixo}-valor`}
            rotulo="Valor (R$)"
            inputMode="decimal"
            placeholder="1.500,00"
            value={brutos.valor}
            erro={erros.valor}
            onChange={(e) => alterar("valor", e.target.value)}
          />
          <TextField
            id={`${prefixo}-vencimento`}
            rotulo="Vencimento"
            type="date"
            value={brutos.vencimento}
            erro={erros.vencimento}
            onChange={(e) => alterar("vencimento", e.target.value)}
          />
        </div>
        <TextField
          id={`${prefixo}-observacao`}
          rotulo="Observação (opcional)"
          maxLength={1000}
          value={brutos.observacao}
          erro={erros.observacao}
          onChange={(e) => alterar("observacao", e.target.value)}
        />
        <Button type="submit" variant="secondary">
          <FilePlus2 aria-hidden="true" />
          Revisar lançamento…
        </Button>
      </form>

      <DialogoConfirmacao
        aberto={pendente !== null}
        aoFechar={() => setPendente(null)}
        titulo="Confirmar lançamento de fatura"
        descricao={organizacao.nome}
        rotuloConfirmar="Lançar fatura"
        rotuloCarregando="Lançando…"
        carregando={lancar.isPending}
        problema={lancar.isError ? problemaDe(lancar.error) : null}
        aoConfirmar={() => {
          if (!pendente) return;
          lancar.mutate(
            { organizacaoId: organizacao.id, corpo: pendente },
            {
              onSuccess: () => {
                setPendente(null);
                setBrutos({ mes: "", valor: "", vencimento: "", observacao: "" });
              },
            },
          );
        }}
      >
        {pendente ? (
          <p className="text-sm leading-6">
            <strong>{formatarMoeda(pendente.valor_brl)}</strong> (reais), referente a {formatarMesAno(pendente.mes_referencia)}, com
            vencimento em {formatarData(pendente.vencimento)}.
            {pendente.observacao ? <span className="block text-muted-foreground">Observação: {pendente.observacao}</span> : null}
          </p>
        ) : null}
      </DialogoConfirmacao>

      <DialogoBaixa alvo={baixando} aoFechar={() => setBaixando(null)} aoConcluir={() => setBaixando(null)} />
    </Bloco>
  );
}

function DialogoBaixa({
  alvo,
  aoFechar,
  aoConcluir,
}: {
  alvo: { id: string; status: "paga" | "cancelada"; rotulo: string } | null;
  aoFechar: () => void;
  aoConcluir: (fatura: FaturaAdmin) => void;
}) {
  const baixar = useBaixarFatura();
  const [referencia, setReferencia] = useState("");
  const paga = alvo?.status === "paga";
  return (
    <DialogoConfirmacao
      aberto={alvo !== null}
      aoFechar={() => {
        baixar.reset();
        setReferencia("");
        aoFechar();
      }}
      titulo={paga ? "Registrar pagamento" : "Cancelar fatura"}
      descricao={alvo ? `Baixa da ${alvo.rotulo}.` : undefined}
      rotuloConfirmar={paga ? "Registrar pagamento" : "Cancelar a fatura"}
      rotuloCarregando="Registrando…"
      perigo={!paga}
      carregando={baixar.isPending}
      problema={baixar.isError ? problemaDe(baixar.error) : null}
      aoConfirmar={() => {
        if (!alvo) return;
        baixar.mutate(
          { faturaId: alvo.id, status: alvo.status, referencia: referencia.trim() || null },
          {
            onSuccess: (fatura) => {
              setReferencia("");
              aoConcluir(fatura);
            },
          },
        );
      }}
    >
      <p className="text-sm leading-6">
        {paga
          ? "A fatura passa a constar como paga, com a data de hoje. A baixa não pode ser desfeita pela tela."
          : "A fatura passa a constar como cancelada. O cancelamento não pode ser desfeito pela tela."}
      </p>
      <TextField
        id="fatura-referencia"
        rotulo={paga ? "Referência do pagamento (opcional)" : "Motivo ou referência do cancelamento (opcional)"}
        descricao={
          paga
            ? "Ex.: número do comprovante ou da ordem bancária. Até 200 caracteres."
            : "Ex.: lançamento em duplicidade ou ajuste contratual. Até 200 caracteres."
        }
        maxLength={200}
        value={referencia}
        onChange={(e) => setReferencia(e.target.value)}
        {...(paga ? { "data-foco-inicial": true } : {})}
      />
    </DialogoConfirmacao>
  );
}

// ------------------------------------------------------------------ encerramento

function Encerramento({ organizacao, assinatura }: { organizacao: OrganizacaoAdmin; assinatura: AssinaturaAdmin }) {
  const encerrar = useEncerrarOrganizacao();
  const [aberto, setAberto] = useState(false);
  const [confirmacao, setConfirmacao] = useState("");
  const [erro, setErro] = useState<string | undefined>();
  const solicitado = Boolean(assinatura.encerramento_solicitado_em) && !assinatura.encerrada_em;

  return (
    <Bloco
      id={`encerramento-${organizacao.id}`}
      titulo="Encerramento"
      descricao="Só é executado a pedido da própria organização. Bloqueia o acesso e NÃO apaga dados: a retenção vai até a data de expurgo."
    >
      {encerrar.isSuccess ? (
        <Alert variant="sucesso" titulo="Encerramento executado">
          <p>{encerrar.data.mensagem}</p>
          {encerrar.data.expurgo_apos ? <p>Expurgo não antes de {formatarData(encerrar.data.expurgo_apos)}.</p> : null}
        </Alert>
      ) : assinatura.encerrada_em || assinatura.encerramento_solicitado_em ? (
        <SituacaoEncerramento assinatura={assinatura} />
      ) : (
        <p className="text-sm text-muted-foreground">A organização não solicitou encerramento.</p>
      )}
      {solicitado && !encerrar.isSuccess ? (
        <Button
          variant="perigo"
          onClick={() => {
            encerrar.reset();
            setConfirmacao("");
            setErro(undefined);
            setAberto(true);
          }}
        >
          Executar encerramento solicitado…
        </Button>
      ) : null}
      <DialogoConfirmacao
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        titulo="Executar encerramento"
        descricao={organizacao.nome}
        rotuloConfirmar="Encerrar a organização"
        rotuloCarregando="Encerrando…"
        perigo
        carregando={encerrar.isPending}
        problema={encerrar.isError ? problemaDe(encerrar.error) : null}
        aoConfirmar={() => {
          if (confirmacao.trim() !== organizacao.slug) {
            setErro(`Digite exatamente “${organizacao.slug}”.`);
            document.getElementById(`encerrar-slug-${organizacao.id}`)?.focus();
            return;
          }
          encerrar.mutate(organizacao.id, { onSuccess: () => setAberto(false) });
        }}
      >
        <p className="text-sm leading-6">
          Solicitado pela organização em{" "}
          {assinatura.encerramento_solicitado_em ? formatarInstante(assinatura.encerramento_solicitado_em) : "—"}. O acesso de todos
          os membros será bloqueado; os dados ficam retidos até a data de expurgo calculada pelo servidor.
        </p>
        <TextField
          id={`encerrar-slug-${organizacao.id}`}
          rotulo={`Para confirmar, digite o identificador: ${organizacao.slug}`}
          autoComplete="off"
          spellCheck={false}
          value={confirmacao}
          erro={erro}
          data-foco-inicial
          onChange={(e) => {
            setConfirmacao(e.target.value);
            if (erro) setErro(undefined);
          }}
        />
      </DialogoConfirmacao>
    </Bloco>
  );
}
