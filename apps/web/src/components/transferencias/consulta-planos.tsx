"use client";

import { Building2, Funnel, FunnelX, SearchX, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";

import { CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Campo } from "@/components/ui/text-field";
import { MAX_CARACTERES_CNPJ } from "@/lib/cnpj";
import { rotuloStatusFonte, useIntegracoes, useVisaoGeral } from "@/lib/consultas";
import { opcoesDeExercicio } from "@/lib/exercicio";
import { formatarCnpj } from "@/lib/formatacao";
import {
  CAMPOS_FILTRO_PLANOS,
  descreverFiltroPlano,
  filtrosPlanosParaParams,
  lerFiltrosPlanosDaUrl,
  RESSALVAS_PLANO_ACAO,
  ROTULOS_FILTRO_PLANOS,
  temFiltrosPlanos,
  validarFiltrosPlanos,
  type BrutosPlanos,
  type CampoFiltroPlano,
  type ErrosPlanos,
  type FiltrosPlanos,
} from "@/lib/filtros-transferencias";
import { UFS } from "@/lib/territorio";
import { PAGINA_PLANOS, usePlanosAcao } from "@/lib/transferencias-especiais";

import { TabelaPlanos } from "./tabela-planos";

const FONTE_TRANSFEREGOV = "transferegov";

/** Ressalvas obrigatórias dos planos de ação (lista e detalhe). */
export function RessalvasPlano() {
  return (
    <Alert variant="info" titulo="Ressalvas">
      <ul aria-label="Ressalvas dos planos de ação" className="list-disc space-y-0.5 pl-4">
        {RESSALVAS_PLANO_ACAO.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </Alert>
  );
}

/**
 * Consulta de planos de ação das transferências especiais ("emendas PIX", Transferegov): filtros
 * por CNPJ do beneficiário, UF, ano e código da emenda (na URL), paginação por cursor.
 */
export function ConsultaPlanos() {
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const chaveUrl = params.toString();
  const { filtros, invalidos } = useMemo(() => lerFiltrosPlanosDaUrl(new URLSearchParams(chaveUrl)), [chaveUrl]);
  const chaveFiltros = filtrosPlanosParaParams(filtros).toString();
  const consulta = usePlanosAcao(filtros);
  const integracoes = useIntegracoes();
  const visao = useVisaoGeral();
  const transferegov = integracoes.data?.find((f) => f.codigo === FONTE_TRANSFEREGOV);
  const planos = useMemo(() => consulta.data?.pages.flatMap((p) => p.items) ?? [], [consulta.data]);
  const cnpjOrganizacao = visao.data?.organizacao?.cnpj ?? null;

  function aplicar(novos: FiltrosPlanos) {
    // o exercício do cabeçalho (?ano=) é o próprio filtro de ano desta página
    const texto = filtrosPlanosParaParams(novos).toString();
    router.replace(texto ? `${caminho}?${texto}` : caminho, { scroll: false });
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Transferências especiais"
        titulo="Transferências especiais (emendas PIX)"
        descricao="Planos de ação das transferências especiais registrados pelos entes no Transferegov: objeto, metas, custeio e investimento por emenda."
      />
      <RessalvasPlano />

      {invalidos.length > 0 ? (
        <Alert variant="aviso" titulo="Alguns parâmetros da URL foram ignorados">
          Valores inválidos para: {invalidos.map((c) => ROTULOS_FILTRO_PLANOS[c]).join(", ")}.
        </Alert>
      ) : null}

      <FormularioFiltrosPlanos key={chaveFiltros} filtros={filtros} cnpjOrganizacao={cnpjOrganizacao} aoAplicar={aplicar} />

      <section aria-labelledby="planos-resultados" className="space-y-3">
        <h2 id="planos-resultados" className="sr-only">
          Resultados
        </h2>
        {consulta.isPending ? (
          <CarregandoTabela rotulo="Carregando planos de ação…" colunas={6} />
        ) : consulta.isError && !consulta.data ? (
          <EstadoErro erro={consulta.error} aoTentarNovamente={() => consulta.refetch()} tentando={consulta.isFetching} />
        ) : planos.length === 0 ? (
          <EstadoVazio
            icone={SearchX}
            titulo={temFiltrosPlanos(filtros) ? "Nenhum plano de ação com estes filtros" : "Nenhum plano de ação na base"}
            acao={
              temFiltrosPlanos(filtros) ? (
                <Button variant="secondary" size="sm" onClick={() => aplicar({})}>
                  <FunnelX aria-hidden="true" />
                  Limpar filtros
                </Button>
              ) : null
            }
          >
            <p>
              A base consolidada não tem planos de ação para esta consulta.
              {transferegov
                ? ` Situação da integração ${transferegov.nome}: ${rotuloStatusFonte(transferegov.status)}.`
                : ""}
            </p>
          </EstadoVazio>
        ) : (
          <TabelaPlanos
            planos={planos}
            legenda={
              <>
                Planos de ação de transferências especiais (Transferegov), do mais recente para o mais antigo. Valores em
                reais (BRL), como declarados no plano; “Não informado” = ausente na fonte. {planos.length}{" "}
                {planos.length === 1 ? "plano exibido" : "planos exibidos"}
                {consulta.hasNextPage ? "; há mais resultados" : ""}.
              </>
            }
            rodape={
              consulta.hasNextPage ? (
                <div className="flex justify-center">
                  <Button
                    variant="secondary"
                    size="sm"
                    carregando={consulta.isFetchingNextPage}
                    onClick={() => consulta.fetchNextPage()}
                  >
                    {consulta.isFetchingNextPage ? "Carregando…" : `Carregar mais (${PAGINA_PLANOS} por vez)`}
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Fim da lista.</p>
              )
            }
          />
        )}
        {consulta.isError && consulta.data ? (
          <Alert variant="erro" titulo="Não foi possível carregar mais planos">
            Tente novamente em instantes.
          </Alert>
        ) : null}
        <NotaFonte
          fonte={transferegov?.nome ?? "Transferegov — dados abertos das transferências especiais"}
          atualizadoEm={transferegov ? transferegov.ultima_sincronizacao_sucesso : undefined}
          rotuloAtualizacao="Última sincronização"
          cobertura="planos de ação declarados pelos entes; consulta à base consolidada, não à fonte em tempo real"
        />
      </section>
    </div>
  );
}

function FormularioFiltrosPlanos({
  filtros,
  cnpjOrganizacao,
  aoAplicar,
}: {
  filtros: FiltrosPlanos;
  cnpjOrganizacao: string | null;
  aoAplicar: (filtros: FiltrosPlanos) => void;
}) {
  const [valores, setValores] = useState<BrutosPlanos>(() => ({
    cnpj: filtros.cnpj ? formatarCnpj(filtros.cnpj) : "",
    uf: filtros.uf ?? "",
    ano: filtros.ano ? String(filtros.ano) : "",
    codigo_emenda: filtros.codigo_emenda ?? "",
  }));
  const [erros, setErros] = useState<ErrosPlanos>({});
  const formulario = useRef<HTMLFormElement>(null);
  const anos = opcoesDeExercicio();
  if (filtros.ano && !anos.includes(filtros.ano)) anos.unshift(filtros.ano);

  function alterar(campo: CampoFiltroPlano, valor: string) {
    setValores((atuais) => ({ ...atuais, [campo]: valor }));
    if (erros[campo]) setErros((atuais) => ({ ...atuais, [campo]: undefined }));
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarFiltrosPlanos(valores);
    setErros(resultado.erros);
    const primeiro = CAMPOS_FILTRO_PLANOS.find((c) => resultado.erros[c]);
    if (primeiro) {
      formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus();
      return;
    }
    aoAplicar(resultado.filtros);
  }

  const ativos = CAMPOS_FILTRO_PLANOS.filter((c) => filtros[c] !== undefined);

  return (
    <section aria-labelledby="planos-filtros" className="cartao-superficie">
      <h2 id="planos-filtros" className="sr-only">
        Filtros
      </h2>
      <form
        ref={formulario}
        role="search"
        aria-label="Filtros dos planos de ação"
        noValidate
        onSubmit={enviar}
        className="space-y-4 p-4 sm:p-5"
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Campo
            id="plano-filtro-cnpj"
            rotulo={ROTULOS_FILTRO_PLANOS.cnpj}
            erro={erros.cnpj}
            descricao="Numérico ou alfanumérico (ex.: 12.ABC.345/01DE-35); pontos, barra e hífen são opcionais."
          >
            {(controle) => (
              <Input
                {...controle}
                name="cnpj"
                value={valores.cnpj ?? ""}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={MAX_CARACTERES_CNPJ}
                placeholder="00.000.000/0000-00"
                onChange={(e) => alterar("cnpj", e.target.value.toUpperCase())}
              />
            )}
          </Campo>
          <Campo id="plano-filtro-uf" rotulo={ROTULOS_FILTRO_PLANOS.uf} erro={erros.uf}>
            {(controle) => (
              <Select {...controle} name="uf" value={valores.uf ?? ""} onChange={(e) => alterar("uf", e.target.value)}>
                <option value="">Todas</option>
                {UFS.map((uf) => (
                  <option key={uf.sigla} value={uf.sigla}>
                    {uf.sigla} — {uf.nome}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
          <Campo id="plano-filtro-ano" rotulo={ROTULOS_FILTRO_PLANOS.ano} erro={erros.ano}>
            {(controle) => (
              <Select {...controle} name="ano" value={valores.ano ?? ""} onChange={(e) => alterar("ano", e.target.value)}>
                <option value="">Todos</option>
                {anos.map((ano) => (
                  <option key={ano} value={ano}>
                    {ano}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
          <Campo
            id="plano-filtro-emenda"
            rotulo={ROTULOS_FILTRO_PLANOS.codigo_emenda}
            erro={erros.codigo_emenda}
            descricao="Completo (12 dígitos) ou autor e número (8 dígitos)."
          >
            {(controle) => (
              <Input
                {...controle}
                name="codigo_emenda"
                value={valores.codigo_emenda ?? ""}
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                maxLength={24}
                onChange={(e) => alterar("codigo_emenda", e.target.value)}
              />
            )}
          </Campo>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">
            <Funnel aria-hidden="true" />
            Aplicar filtros
          </Button>
          {cnpjOrganizacao ? (
            <Button
              variant="secondary"
              aria-pressed={filtros.cnpj === cnpjOrganizacao}
              onClick={() => aoAplicar({ ...filtros, cnpj: cnpjOrganizacao })}
              className="h-auto min-h-10 max-w-full whitespace-normal py-2 text-left"
            >
              <Building2 aria-hidden="true" />
              <span>CNPJ da organização: {formatarCnpj(cnpjOrganizacao)}</span>
            </Button>
          ) : null}
          {temFiltrosPlanos(filtros) ? (
            <Button variant="ghost" onClick={() => aoAplicar({})}>
              <FunnelX aria-hidden="true" />
              Limpar filtros
            </Button>
          ) : null}
        </div>
      </form>
      {ativos.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3 sm:px-5">
          <p className="text-xs font-medium text-muted-foreground">Filtros aplicados:</p>
          <ul className="flex flex-wrap gap-2">
            {ativos.map((campo) => {
              const descricao = descreverFiltroPlano(campo, filtros) ?? campo;
              return (
                <li key={campo}>
                  <span className="inline-flex items-center gap-1 rounded-sm border bg-surface-muted py-0.5 pl-2 pr-0.5 text-xs">
                    {descricao}
                    <button
                      type="button"
                      onClick={() => {
                        const restantes = { ...filtros };
                        delete restantes[campo];
                        aoAplicar(restantes);
                      }}
                      className="inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground hover:bg-background hover:text-foreground"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                      <span className="sr-only">Remover filtro {descricao}</span>
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

