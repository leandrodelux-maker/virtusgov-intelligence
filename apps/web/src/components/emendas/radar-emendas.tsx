"use client";

import { Cable, FunnelX, SearchX } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  FONTE_CGU,
  rotuloAutenticacao,
  rotuloStatusFonte,
  useEmendas,
  useIntegracoes,
  type EmendaResumo,
  type Integracao,
} from "@/lib/consultas";
import {
  filtrosParaParams,
  lerFiltrosDaUrl,
  ROTULOS_FILTRO,
  temFiltros,
  type FiltrosEmendas,
} from "@/lib/filtros-emendas";
import { formatarInstante } from "@/lib/formatacao";

import { BuscasSalvas } from "./buscas-salvas";
import { ExportarCsv } from "./exportar-csv";
import { FormularioFiltros } from "./formulario-filtros";
import { TabelaEmendas } from "./tabela-emendas";

const SEM_EMENDAS: EmendaResumo[] = [];

/**
 * Radar de emendas (GET /api/v1/emendas). Filtros na URL, paginação por cursor ("Carregar
 * mais"), exportação CSV com os filtros atuais e buscas salvas da organização.
 */
export function RadarEmendas() {
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const chaveUrl = params.toString();
  const { filtros, invalidos } = useMemo(
    () => lerFiltrosDaUrl(new URLSearchParams(chaveUrl)),
    [chaveUrl],
  );
  const chaveFiltros = filtrosParaParams(filtros).toString();

  const consulta = useEmendas(filtros);
  const integracoes = useIntegracoes();
  const cgu = integracoes.data?.find((f) => f.codigo === FONTE_CGU);

  const emendas = useMemo(
    () => consulta.data?.pages.flatMap((pagina) => pagina.items) ?? SEM_EMENDAS,
    [consulta.data],
  );

  function aplicar(novos: FiltrosEmendas) {
    const consultaUrl = filtrosParaParams(novos).toString();
    router.replace(consultaUrl ? `${caminho}?${consultaUrl}` : caminho, { scroll: false });
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Radar de emendas"
        titulo="Emendas parlamentares federais"
        descricao={
          <>
            Emendas e documentos financeiros consolidados a partir da CGU. Empenho, liquidação e
            pagamento são fases distintas e nunca somadas entre si; o saldo municipal não é
            inferido a partir de pagamentos.
          </>
        }
        acoes={<ExportarCsv filtros={filtros} />}
      />

      {invalidos.length > 0 ? (
        <Alert variant="aviso" titulo="Alguns parâmetros da URL foram ignorados">
          Valores inválidos para: {invalidos.map((campo) => ROTULOS_FILTRO[campo]).join(", ")}.
        </Alert>
      ) : null}

      <FormularioFiltros key={chaveFiltros} filtros={filtros} aoAplicar={aplicar} />
      <BuscasSalvas filtros={filtros} aoAplicar={aplicar} />

      <section aria-labelledby="resultados-titulo" className="space-y-3">
        <h2 id="resultados-titulo" className="sr-only">
          Resultados
        </h2>
        {consulta.isPending ? (
          <CarregandoTabela rotulo="Carregando emendas…" colunas={6} />
        ) : consulta.isError && !consulta.data ? (
          <EstadoErro
            erro={consulta.error}
            aoTentarNovamente={() => consulta.refetch()}
            tentando={consulta.isFetching}
          />
        ) : emendas.length === 0 ? (
          <RadarVazio
            comFiltros={temFiltros(filtros)}
            cgu={cgu}
            statusIndisponivel={integracoes.isError}
            aoLimpar={() => aplicar({})}
          />
        ) : (
          <>
            <TabelaEmendas
              emendas={emendas}
              cnpj={filtros.cnpj}
              haMais={Boolean(consulta.hasNextPage)}
              rodape={
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p aria-live="polite" className="text-sm text-muted-foreground">
                    {emendas.length} {emendas.length === 1 ? "emenda exibida" : "emendas exibidas"}
                    {consulta.hasNextPage ? " · há mais resultados" : " · fim da lista"}
                  </p>
                  {consulta.hasNextPage ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      carregando={consulta.isFetchingNextPage}
                      onClick={() => consulta.fetchNextPage()}
                    >
                      {consulta.isFetchingNextPage ? "Carregando…" : "Carregar mais"}
                    </Button>
                  ) : null}
                </div>
              }
            />
            {consulta.isFetchNextPageError ? (
              <EstadoErro
                erro={consulta.error}
                aoTentarNovamente={() => consulta.fetchNextPage()}
                tentando={consulta.isFetchingNextPage}
              />
            ) : null}
          </>
        )}
        <NotaFonte
          fonte={cgu?.nome ?? "CGU — API do Portal da Transparência"}
          atualizadoEm={cgu ? cgu.ultima_sincronizacao_sucesso : undefined}
          rotuloAtualizacao="Última sincronização"
          documentacao={cgu?.documentacao}
        />
      </section>
    </div>
  );
}

/** Estado vazio honesto: explica a ausência de dados com o status real da integração CGU. */
function RadarVazio({
  comFiltros,
  cgu,
  statusIndisponivel,
  aoLimpar,
}: {
  comFiltros: boolean;
  cgu: Integracao | undefined;
  statusIndisponivel: boolean;
  aoLimpar: () => void;
}) {
  const linkCentral = (
    <Link href="/integracoes" className={buttonVariants({ variant: "secondary", size: "sm" })}>
      <Cable aria-hidden="true" />
      Ver a Central de integrações
    </Link>
  );

  if (comFiltros && cgu?.status === "ativo") {
    return (
      <EstadoVazio
        icone={SearchX}
        titulo="Nenhuma emenda corresponde aos filtros"
        acao={
          <Button variant="secondary" size="sm" onClick={aoLimpar}>
            <FunnelX aria-hidden="true" />
            Limpar filtros
          </Button>
        }
      >
        <p>Revise os filtros aplicados ou amplie a busca.</p>
      </EstadoVazio>
    );
  }

  if (!cgu) {
    return (
      <EstadoVazio
        titulo={comFiltros ? "Nenhuma emenda encontrada" : "Nenhuma emenda na base consolidada"}
        acao={linkCentral}
      >
        <p>
          {statusIndisponivel
            ? "Não foi possível consultar agora o status da integração com a CGU, origem das emendas."
            : "A fonte de emendas (CGU) não consta do catálogo de integrações."}
        </p>
      </EstadoVazio>
    );
  }

  if (cgu.status !== "ativo") {
    return (
      <EstadoVazio
        titulo="Nenhuma emenda na base consolidada"
        acao={
          <>
            {linkCentral}
            {comFiltros ? (
              <Button variant="ghost" size="sm" onClick={aoLimpar}>
                Limpar filtros
              </Button>
            ) : null}
          </>
        }
      >
        <p>
          As emendas vêm da integração <strong className="text-foreground">{cgu.nome}</strong>, que
          está com status{" "}
          <strong className="text-foreground">“{rotuloStatusFonte(cgu.status)}”</strong>{" "}
          (autenticação: {rotuloAutenticacao(cgu.autenticacao)}).
        </p>
        <p>
          Enquanto a integração não for ativada e sincronizada, o radar permanece vazio: nenhum
          dado é exibido sem fonte oficial.
        </p>
        {cgu.observacoes ? <p>Observação do catálogo: {cgu.observacoes}</p> : null}
      </EstadoVazio>
    );
  }

  return (
    <EstadoVazio
      titulo={comFiltros ? "Nenhuma emenda corresponde aos filtros" : "Nenhuma emenda sincronizada ainda"}
      acao={linkCentral}
    >
      <p>
        A integração {cgu.nome} está ativa.{" "}
        {cgu.ultima_sincronizacao_sucesso
          ? `Última sincronização com sucesso em ${formatarInstante(cgu.ultima_sincronizacao_sucesso)} (horário de Brasília).`
          : "Ainda não houve sincronização concluída com sucesso."}
      </p>
    </EstadoVazio>
  );
}
