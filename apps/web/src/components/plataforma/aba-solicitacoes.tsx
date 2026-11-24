"use client";

import { Check, Inbox, X } from "lucide-react";
import { useState } from "react";

import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { SeloSituacao } from "@/components/configuracoes/rotulos";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogoConfirmacao } from "@/components/ui/dialogo-confirmacao";
import { Select } from "@/components/ui/select";
import { Campo, TextField } from "@/components/ui/text-field";
import { Textarea } from "@/components/ui/textarea";
import { problemaDe } from "@/lib/api";
import { formatarCnpj, formatarInstante } from "@/lib/formatacao";
import { useDecidirSolicitacao, usePlanosAdmin, useSolicitacoesAcesso, type SolicitacaoAcesso } from "@/lib/plataforma";
import { descreverStatusSolicitacao, rotuloTipo, sugerirSlug, validarSlug } from "@/lib/regras-saas";

type Filtro = "pendente" | "todas" | "aprovada" | "rejeitada";

/**
 * Solicitações de acesso (GET /admin/solicitacoes): aprovar cria a organização com o
 * identificador e o plano escolhidos e convida o contato como administrador; rejeitar só registra
 * a decisão. Ambos pedem confirmação.
 */
export function AbaSolicitacoes() {
  const solicitacoes = useSolicitacoesAcesso();
  const [filtro, setFiltro] = useState<Filtro>("pendente");
  const [decidindo, setDecidindo] = useState<{ s: SolicitacaoAcesso; decisao: "aprovar" | "rejeitar" } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  if (solicitacoes.isPending) return <CarregandoBloco rotulo="Carregando as solicitações…" />;
  if (solicitacoes.isError && !solicitacoes.data) {
    return <EstadoErro erro={solicitacoes.error} aoTentarNovamente={() => solicitacoes.refetch()} tentando={solicitacoes.isFetching} />;
  }
  const lista = solicitacoes.data.filter((s) => filtro === "todas" || s.status === filtro);
  const pendentes = solicitacoes.data.filter((s) => s.status === "pendente").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Campo id="admin-filtro-solicitacoes" rotulo="Exibir" className="w-56">
          {(controle) => (
            <Select {...controle} value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)}>
              <option value="pendente">Pendentes ({pendentes})</option>
              <option value="todas">Todas ({solicitacoes.data.length})</option>
              <option value="aprovada">Aprovadas</option>
              <option value="rejeitada">Rejeitadas</option>
            </Select>
          )}
        </Campo>
        <p className="text-xs text-muted-foreground">Até 200 solicitações mais recentes.</p>
      </div>
      {aviso ? (
        <Alert variant="sucesso" titulo="Decisão registrada">
          {aviso}
        </Alert>
      ) : null}
      {lista.length === 0 ? (
        <EstadoVazio icone={Inbox} titulo={filtro === "pendente" ? "Nenhuma solicitação pendente" : "Nenhuma solicitação neste filtro"}>
          <p>Solicitações chegam pelo formulário público “Solicitar acesso”.</p>
        </EstadoVazio>
      ) : (
        <ul aria-label="Solicitações de acesso" className="space-y-3">
          {lista.map((s) => (
            <li key={s.id}>
              <article aria-label={s.instituicao} className="space-y-3 rounded-md border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold break-words">{s.instituicao}</h3>
                    <p className="text-xs text-muted-foreground">
                      {rotuloTipo(s.tipo)} · CNPJ {formatarCnpj(s.cnpj)}
                      {s.municipio_ibge ? ` · município IBGE ${s.municipio_ibge}` : ""}
                    </p>
                  </div>
                  <SeloSituacao descricao={descreverStatusSolicitacao(s.status)} />
                </div>
                <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
                  <div className="min-w-0">
                    <dt className="inline text-muted-foreground">Contato: </dt>
                    <dd className="inline break-words">{s.contato_nome}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="inline text-muted-foreground">E-mail: </dt>
                    <dd className="inline break-all">{s.contato_email}</dd>
                  </div>
                  <div>
                    <dt className="inline text-muted-foreground">Recebida em: </dt>
                    <dd className="inline">
                      <time dateTime={s.criada_em}>{formatarInstante(s.criada_em)}</time>
                    </dd>
                  </div>
                  {s.decidida_em ? (
                    <div>
                      <dt className="inline text-muted-foreground">Decidida em: </dt>
                      <dd className="inline">
                        <time dateTime={s.decidida_em}>{formatarInstante(s.decidida_em)}</time>
                      </dd>
                    </div>
                  ) : null}
                </dl>
                {s.mensagem ? (
                  <p className="whitespace-pre-line rounded-md bg-surface-muted/50 px-3 py-2 text-sm leading-6 break-words">{s.mensagem}</p>
                ) : null}
                {s.nota_decisao ? (
                  <p className="text-sm break-words">
                    <span className="font-medium">Nota da decisão:</span> {s.nota_decisao}
                  </p>
                ) : null}
                {s.status === "pendente" ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        setAviso(null);
                        setDecidindo({ s, decisao: "aprovar" });
                      }}
                      aria-label={`Aprovar a solicitação de ${s.instituicao}`}
                    >
                      <Check aria-hidden="true" />
                      Aprovar…
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setAviso(null);
                        setDecidindo({ s, decisao: "rejeitar" });
                      }}
                      aria-label={`Rejeitar a solicitação de ${s.instituicao}`}
                    >
                      <X aria-hidden="true" />
                      Rejeitar…
                    </Button>
                  </div>
                ) : null}
              </article>
            </li>
          ))}
        </ul>
      )}
      <NotaFonte
        fonte="formulário público de solicitação de acesso"
        atualizadoEm={new Date(solicitacoes.dataUpdatedAt).toISOString()}
        rotuloAtualizacao="Consultado em"
      />
      {decidindo ? (
        <DialogoDecisao
          key={`${decidindo.s.id}-${decidindo.decisao}`}
          solicitacao={decidindo.s}
          decisao={decidindo.decisao}
          aoFechar={() => setDecidindo(null)}
          aoConcluir={(texto) => {
            setDecidindo(null);
            setAviso(texto);
          }}
        />
      ) : null}
    </div>
  );
}

function DialogoDecisao({
  solicitacao,
  decisao,
  aoFechar,
  aoConcluir,
}: {
  solicitacao: SolicitacaoAcesso;
  decisao: "aprovar" | "rejeitar";
  aoFechar: () => void;
  aoConcluir: (texto: string) => void;
}) {
  const decidir = useDecidirSolicitacao();
  const planos = usePlanosAdmin(decisao === "aprovar");
  const ativos = (planos.data ?? []).filter((p) => p.ativo !== false);
  const [slug, setSlug] = useState(() => sugerirSlug(solicitacao.instituicao));
  const [plano, setPlano] = useState("");
  const [nota, setNota] = useState("");
  const [erroSlug, setErroSlug] = useState<string | undefined>();
  const aprovar = decisao === "aprovar";
  // padrão do contrato (DecisaoSolicitacaoIn.plano = "piloto") quando existir
  const planoEscolhido = plano || (ativos.some((p) => p.codigo === "piloto") ? "piloto" : (ativos[0]?.codigo ?? ""));

  return (
    <DialogoConfirmacao
      aberto
      aoFechar={aoFechar}
      titulo={aprovar ? "Aprovar solicitação de acesso" : "Rejeitar solicitação de acesso"}
      descricao={solicitacao.instituicao}
      rotuloConfirmar={aprovar ? "Aprovar e criar organização" : "Rejeitar"}
      rotuloCarregando="Registrando…"
      perigo={!aprovar}
      carregando={decidir.isPending}
      problema={decidir.isError ? problemaDe(decidir.error) : null}
      aoConfirmar={() => {
        if (aprovar) {
          const erro = validarSlug(slug);
          setErroSlug(erro);
          if (erro) {
            document.getElementById("decisao-slug")?.focus();
            return;
          }
        }
        decidir.mutate(
          {
            id: solicitacao.id,
            decisao,
            nota: nota.trim() || null,
            ...(aprovar ? { slug: slug.trim(), plano: planoEscolhido || undefined } : {}),
          },
          {
            onSuccess: () =>
              aoConcluir(
                aprovar
                  ? `“${solicitacao.instituicao}” aprovada: organização criada com o identificador ${slug.trim()} e convite de administrador criado para ${solicitacao.contato_email}.`
                  : `Solicitação de “${solicitacao.instituicao}” rejeitada.`,
              ),
          },
        );
      }}
    >
      {aprovar ? (
        <>
          <p className="text-sm leading-6">
            Cria a organização ({rotuloTipo(solicitacao.tipo)}, CNPJ {formatarCnpj(solicitacao.cnpj)}) e um convite de
            administrador para <span className="break-all">{solicitacao.contato_email}</span>.
          </p>
          <TextField
            id="decisao-slug"
            rotulo="Identificador (slug) da nova organização"
            descricao="Usado no endereço do portal público (/portal/identificador). Letras minúsculas, números e hífens."
            maxLength={80}
            autoComplete="off"
            spellCheck={false}
            value={slug}
            erro={erroSlug}
            data-foco-inicial
            onChange={(e) => {
              setSlug(e.target.value);
              if (erroSlug) setErroSlug(undefined);
            }}
          />
          <Campo id="decisao-plano" rotulo="Plano inicial">
            {(controle) => (
              <Select {...controle} value={planoEscolhido} onChange={(e) => setPlano(e.target.value)} disabled={planos.isPending}>
                {ativos.length === 0 ? <option value="">{planos.isPending ? "Carregando planos…" : "Padrão do servidor (piloto)"}</option> : null}
                {ativos.map((p) => (
                  <option key={p.codigo} value={p.codigo}>
                    {p.nome} ({p.codigo})
                  </option>
                ))}
              </Select>
            )}
          </Campo>
        </>
      ) : (
        <p className="text-sm leading-6">A decisão fica registrada; nenhuma organização é criada.</p>
      )}
      <Campo id="decisao-nota" rotulo="Nota da decisão (opcional)" descricao="Até 1000 caracteres.">
        {(controle) => (
          <Textarea
            {...controle}
            rows={2}
            maxLength={1000}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            {...(aprovar ? {} : { "data-foco-inicial": true })}
          />
        )}
      </Campo>
    </DialogoConfirmacao>
  );
}
