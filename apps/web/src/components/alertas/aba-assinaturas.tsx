"use client";

import { BellRing, History, Pause, Pencil, Play, Trash2 } from "lucide-react";
import { useState } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { podeAssinarAlertas, useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialogo, RodapeDialogo } from "@/components/ui/dialogo";
import { problemaDe } from "@/lib/api";
import {
  useAlterarAssinatura,
  useAssinaturas,
  useExcluirAssinatura,
  type AssinaturaAlerta,
  type TipoEventoAlerta,
} from "@/lib/alertas";
import { descreverAgenda, mascararTelefone, rotuloCanal } from "@/lib/assinaturas-alertas";
import type { Integracao } from "@/lib/consultas";
import { formatarInstante } from "@/lib/formatacao";

import { DialogoEditarAssinatura } from "./dialogo-editar-assinatura";
import { FormularioAssinatura } from "./formulario-assinatura";
import { SituacaoAssinatura } from "./rotulos";

function escopoDe(a: AssinaturaAlerta): string {
  if (a.sujeito) return `Sujeito ${a.sujeito}`;
  if (a.municipio_ibge) return `Município IBGE ${a.municipio_ibge}`;
  return "Cobertura da organização";
}

/**
 * Preferências de alertas (opt-in): assinaturas do próprio usuário (GET/POST/PATCH/DELETE
 * /api/v1/alertas/assinaturas). Pausar não descadastra; o descadastro pelo link do e-mail é
 * definitivo para a assinatura.
 */
export function AbaAssinaturas({
  tipos,
  fontes,
  municipioOrganizacao,
  aoVerEntregas,
}: {
  tipos: TipoEventoAlerta[] | undefined;
  fontes: Integracao[] | undefined;
  municipioOrganizacao: { codigo_ibge: string; nome: string; uf: string } | null;
  aoVerEntregas: (assinaturaId: string) => void;
}) {
  const sessao = useSessaoAtiva();
  const pode = podeAssinarAlertas(sessao);
  const consulta = useAssinaturas();
  const alterar = useAlterarAssinatura();
  const excluir = useExcluirAssinatura();
  const [whatsappIndisponivel, setWhatsappIndisponivel] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [versaoFormulario, setVersaoFormulario] = useState(0);
  const [editando, setEditando] = useState<AssinaturaAlerta | null>(null);
  const [excluindo, setExcluindo] = useState<AssinaturaAlerta | null>(null);
  const assinaturas = consulta.data ?? [];
  const rotuloTipo = (codigo: string) => tipos?.find((t) => t.codigo === codigo)?.descricao ?? codigo;
  const problemaAcao = alterar.isError ? problemaDe(alterar.error) : null;

  return (
    <div className="space-y-6">
      <Alert variant="info" titulo="Alertas só para quem assina (opt-in)">
        Você recebe apenas os alertas que assinar aqui. Cada e-mail traz um link de descadastro, que
        cancela só aquela assinatura. Alertas são informativos: não constituem parecer jurídico nem
        autorizam despesa.
      </Alert>

      {aviso ? (
        <Alert variant="sucesso" titulo="Pronto">
          {aviso}
        </Alert>
      ) : null}
      <AlertaProblema problema={problemaAcao} />

      <section aria-labelledby="assinaturas-lista" className="space-y-3">
        <h2 id="assinaturas-lista" className="text-base font-semibold leading-6">
          Minhas assinaturas
        </h2>
        {consulta.isPending ? (
          <CarregandoBloco rotulo="Carregando assinaturas…" />
        ) : consulta.isError && !consulta.data ? (
          <EstadoErro erro={consulta.error} aoTentarNovamente={() => consulta.refetch()} tentando={consulta.isFetching} />
        ) : assinaturas.length === 0 ? (
          <EstadoVazio icone={BellRing} titulo="Você ainda não assina nenhum alerta">
            <p>Crie uma assinatura abaixo escolhendo os tipos de evento, o escopo e a frequência.</p>
          </EstadoVazio>
        ) : (
          <ul className="grid gap-3 xl:grid-cols-2">
            {assinaturas.map((a) => {
              const idTitulo = `assinatura-${a.id}`;
              const descadastrada = Boolean(a.descadastrada_em);
              return (
                <li key={a.id}>
                  <article aria-labelledby={idTitulo} className="h-full space-y-3 rounded-md border bg-surface p-4">
                    <header className="flex flex-wrap items-start justify-between gap-2">
                      <h3 id={idTitulo} className="min-w-0 break-words text-sm font-semibold leading-6">
                        {a.nome}
                      </h3>
                      <SituacaoAssinatura ativa={a.ativa} descadastradaEm={a.descadastrada_em} />
                    </header>
                    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-muted-foreground">Tipos de evento</dt>
                        <dd>
                          <ul className="list-disc pl-5">
                            {a.tipos.map((t) => (
                              <li key={t}>{rotuloTipo(t)}</li>
                            ))}
                          </ul>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Escopo</dt>
                        <dd className="break-words">{escopoDe(a)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">Canal</dt>
                        <dd>
                          {rotuloCanal(a.canal)}
                          {a.canal === "whatsapp" ? ` ${mascararTelefone(a.telefone_final)}` : ""}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-muted-foreground">Agenda</dt>
                        <dd>{descreverAgenda(a)}</dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-muted-foreground">Criada em</dt>
                        <dd>
                          <time dateTime={a.criada_em}>{formatarInstante(a.criada_em)}</time>
                          {a.descadastrada_em ? (
                            <>
                              {" · descadastrada em "}
                              <time dateTime={a.descadastrada_em}>{formatarInstante(a.descadastrada_em)}</time>
                            </>
                          ) : null}
                        </dd>
                      </div>
                    </dl>
                    {descadastrada ? (
                      <p className="text-xs text-muted-foreground">
                        Descadastrada pelo link do e-mail: para voltar a receber, crie uma nova assinatura.
                      </p>
                    ) : null}
                    <div className="flex flex-wrap gap-2 border-t pt-3">
                      {!descadastrada ? (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-haspopup="dialog"
                            aria-label={`Alterar a assinatura “${a.nome}”`}
                            onClick={() => setEditando(a)}
                          >
                            <Pencil aria-hidden="true" />
                            Alterar
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            carregando={alterar.isPending && alterar.variables?.id === a.id}
                            aria-label={`${a.ativa ? "Pausar" : "Reativar"} a assinatura “${a.nome}”`}
                            onClick={() => {
                              setAviso(null);
                              alterar.mutate(
                                { id: a.id, dados: { ativa: !a.ativa } },
                                {
                                  onSuccess: (r) =>
                                    setAviso(`Assinatura “${r.nome}” ${r.ativa ? "reativada" : "pausada"}.`),
                                },
                              );
                            }}
                          >
                            {a.ativa ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                            {a.ativa ? "Pausar" : "Reativar"}
                          </Button>
                        </>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Ver entregas da assinatura “${a.nome}”`}
                        onClick={() => aoVerEntregas(a.id)}
                      >
                        <History aria-hidden="true" />
                        Entregas
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-haspopup="dialog"
                        aria-label={`Excluir a assinatura “${a.nome}”`}
                        onClick={() => {
                          excluir.reset();
                          setExcluindo(a);
                        }}
                      >
                        <Trash2 aria-hidden="true" />
                        Excluir
                      </Button>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="assinaturas-nova" className="space-y-3 rounded-md border bg-surface p-4 sm:p-5">
        <h2 id="assinaturas-nova" className="text-base font-semibold leading-6">
          Nova assinatura
        </h2>
        {!pode ? (
          <Alert variant="info" titulo="Sem permissão para assinar alertas">
            Seu papel nesta organização não permite assinar alertas.
          </Alert>
        ) : !tipos ? (
          <CarregandoBloco rotulo="Carregando tipos de evento…" />
        ) : (
          <FormularioAssinatura
            key={versaoFormulario}
            tipos={tipos}
            fontes={fontes}
            email={sessao.usuario.email}
            municipioOrganizacao={municipioOrganizacao}
            whatsappIndisponivel={whatsappIndisponivel}
            aoCanalIndisponivel={setWhatsappIndisponivel}
            aoCriar={(a) => {
              setAviso(`Assinatura “${a.nome}” criada. ${descreverAgenda(a)}.`);
              setVersaoFormulario((v) => v + 1);
              document.getElementById("assinaturas-lista")?.scrollIntoView({ block: "start" });
            }}
          />
        )}
      </section>

      <DialogoEditarAssinatura
        assinatura={editando}
        tipos={tipos ?? []}
        fontes={fontes}
        aoFechar={() => setEditando(null)}
        aoSalvar={(a) => {
          setEditando(null);
          setAviso(`Assinatura “${a.nome}” atualizada.`);
        }}
      />

      <Dialogo
        aberto={Boolean(excluindo)}
        aoFechar={() => setExcluindo(null)}
        titulo="Excluir assinatura"
        descricao={excluindo ? `“${excluindo.nome}” e o registro de entregas desta assinatura serão excluídos.` : undefined}
      >
        <div className="space-y-4 p-5">
          <p className="text-sm leading-6">
            A exclusão é definitiva. Para apenas parar de receber por um tempo, use “Pausar”.
          </p>
          <AlertaProblema problema={excluir.isError ? problemaDe(excluir.error) : null} />
          <RodapeDialogo>
            <Button variant="secondary" onClick={() => setExcluindo(null)} data-foco-inicial>
              Cancelar
            </Button>
            <Button
              variant="perigo"
              carregando={excluir.isPending}
              onClick={() => {
                if (!excluindo) return;
                const nome = excluindo.nome;
                excluir.mutate(excluindo.id, {
                  onSuccess: () => {
                    setExcluindo(null);
                    setAviso(`Assinatura “${nome}” excluída.`);
                  },
                });
              }}
            >
              <Trash2 aria-hidden="true" />
              Excluir definitivamente
            </Button>
          </RodapeDialogo>
        </div>
      </Dialogo>
    </div>
  );
}
