"use client";

import { Cable, FileSearch, SearchX } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { BaixarArquivo } from "@/components/dados/baixar-arquivo";
import { CarregandoBloco, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { FONTE_PNCP, usePesquisaPrecos } from "@/lib/compras";
import { rotuloStatusFonte, useIntegracoes, useVisaoGeral, type Integracao } from "@/lib/consultas";
import { PARAMETRO_ANO } from "@/lib/exercicio";
import {
  filtrosPrecosParaParams,
  lerFiltrosPrecosDaUrl,
  ROTULOS_PRECOS,
  urlPesquisaCsv,
  type FiltrosPrecos,
} from "@/lib/filtros-compras";
import { formatarInstante, formatarInteiro } from "@/lib/formatacao";

import { FormularioPesquisaPrecos } from "./formulario-pesquisa";
import { GrupoDePrecos } from "./grupo-precos";
import { NavegacaoCompras } from "./navegacao-compras";

/** Aviso permanente: subsídio, nunca pesquisa de preços oficial. */
export function AvisoSubsidio() {
  return (
    <Alert variant="aviso" titulo="Subsídio — não substitui a pesquisa de preços oficial">
      Os valores apoiam a elaboração de estudos técnicos preliminares e termos de referência, mas
      não substituem a pesquisa de preços formal exigida pela legislação e pelas normas do órgão.
      Confira cada item na fonte oficial antes de usá-lo.
    </Alert>
  );
}

/**
 * Pesquisa de preços (GET /api/v1/precos/pesquisa): grupos por unidade normalizada, estatísticas,
 * amostra com outliers excluídos e justificados, metodologia e ressalvas da API. Filtros na URL;
 * a exportação CSV reproduz exatamente a pesquisa exibida.
 */
export function PesquisaPrecos() {
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const chaveUrl = params.toString();
  const { filtros, invalidos } = useMemo(
    () => lerFiltrosPrecosDaUrl(new URLSearchParams(chaveUrl)),
    [chaveUrl],
  );
  const chaveFiltros = filtrosPrecosParaParams(filtros).toString();
  const consulta = usePesquisaPrecos(filtros);
  const integracoes = useIntegracoes();
  const visao = useVisaoGeral();
  const pncp = integracoes.data?.find((f) => f.codigo === FONTE_PNCP);
  const pesquisa = filtros.termo ? consulta.data : undefined;

  function aplicar(novos: FiltrosPrecos) {
    const consultaUrl = filtrosPrecosParaParams(novos);
    const ano = new URLSearchParams(chaveUrl).get(PARAMETRO_ANO);
    if (ano) consultaUrl.set(PARAMETRO_ANO, ano);
    const texto = consultaUrl.toString();
    router.replace(texto ? `${caminho}?${texto}` : caminho, { scroll: false });
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Compras e preços"
        titulo="Pesquisa de preços"
        descricao={
          <>
            Valores unitários estimados de itens publicados no Portal Nacional de Contratações
            Públicas (PNCP), agrupados por unidade de medida normalizada — unidades diferentes
            nunca são misturadas.
          </>
        }
        acoes={
          pesquisa && pesquisa.grupos.length > 0 ? (
            <BaixarArquivo
              href={urlPesquisaCsv(filtros)}
              nome="pesquisa-precos.csv"
              aceitar="text/csv"
              rotulo="Exportar CSV"
              rotuloAcessivel="Exportar CSV da pesquisa de preços"
            />
          ) : null
        }
      />
      <NavegacaoCompras />
      <AvisoSubsidio />

      {invalidos.length > 0 ? (
        <Alert variant="aviso" titulo="Alguns parâmetros da URL foram ignorados">
          Valores inválidos para: {invalidos.map((campo) => ROTULOS_PRECOS[campo]).join(", ")}.
        </Alert>
      ) : null}

      <FormularioPesquisaPrecos
        key={chaveFiltros}
        filtros={filtros}
        organizacao={visao.data?.organizacao}
        aoAplicar={aplicar}
      />

      <section aria-labelledby="precos-resultado" className="space-y-4">
        <h2 id="precos-resultado" className="text-base font-semibold leading-6">
          Resultado
        </h2>
        {!filtros.termo ? (
          <EstadoVazio icone={FileSearch} titulo="Informe a descrição do item para pesquisar">
            <p>
              A pesquisa reúne itens do PNCP com valor unitário estimado informado e mostra, para
              cada unidade de medida, a mediana, os quartis e os valores excluídos como outliers.
            </p>
          </EstadoVazio>
        ) : consulta.isPending ? (
          <div role="status" className="space-y-3">
            <span className="sr-only">Carregando a pesquisa de preços…</span>
            <CarregandoBloco />
            <CarregandoBloco />
          </div>
        ) : consulta.isError && !pesquisa ? (
          <EstadoErro
            erro={consulta.error}
            aoTentarNovamente={() => consulta.refetch()}
            tentando={consulta.isFetching}
          />
        ) : pesquisa && pesquisa.grupos.length === 0 ? (
          <PrecosVazio pncp={pncp} statusIndisponivel={integracoes.isError} />
        ) : pesquisa ? (
          <>
            <p aria-live="polite" className="text-sm text-muted-foreground">
              {formatarInteiro(pesquisa.grupos.length)}{" "}
              {pesquisa.grupos.length === 1 ? "grupo de unidade" : "grupos de unidade"} ·{" "}
              {formatarInteiro(pesquisa.grupos.reduce((total, g) => total + g.total, 0))} valores
              comparáveis no recorte.
              {consulta.isFetching ? " Atualizando…" : ""}
            </p>
            {pesquisa.grupos.map((grupo, indice) => (
              <GrupoDePrecos key={grupo.unidade ?? "__sem_unidade__"} grupo={grupo} indice={indice} />
            ))}
            <section aria-labelledby="precos-metodologia" className="space-y-3 rounded-md border bg-surface p-4 sm:p-5">
              <h3 id="precos-metodologia" className="text-base font-semibold leading-6">
                Metodologia e ressalvas
              </h3>
              <p className="text-sm leading-6 text-pretty">{pesquisa.metodologia}</p>
              <ul aria-label="Ressalvas da pesquisa" className="list-disc space-y-1 pl-5 text-sm leading-6">
                {pesquisa.ressalvas.map((ressalva) => (
                  <li key={ressalva}>{ressalva}</li>
                ))}
              </ul>
            </section>
          </>
        ) : null}

        <NotaFonte
          fonte={pncp?.nome ?? "PNCP — API de consulta"}
          atualizadoEm={pesquisa ? pesquisa.dados_ate : pncp ? pncp.ultima_sincronizacao_sucesso : undefined}
          rotuloAtualizacao={pesquisa ? "Dados da amostra atualizados até" : "Última sincronização"}
          cobertura="itens sincronizados do PNCP na base consolidada (recortes por município e período)"
          documentacao={pncp?.documentacao}
        />
      </section>
    </div>
  );
}

function PrecosVazio({
  pncp,
  statusIndisponivel,
}: {
  pncp: Integracao | undefined;
  statusIndisponivel: boolean;
}) {
  return (
    <EstadoVazio
      icone={SearchX}
      titulo="Nenhum item comparável encontrado"
      acao={
        <Link href="/integracoes" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <Cable aria-hidden="true" />
          Ver a Central de integrações
        </Link>
      }
    >
      <p>
        Nenhum item com valor unitário estimado contém todos os termos no recorte escolhido. Tente
        menos termos, outra grafia ou um período maior.
      </p>
      <p>
        {statusIndisponivel || !pncp
          ? "Não foi possível consultar agora o status da integração com o PNCP."
          : pncp.status !== "ativo"
            ? `A integração ${pncp.nome} está com status “${rotuloStatusFonte(pncp.status)}”: a base pode não ter itens sincronizados.`
            : pncp.ultima_sincronizacao_sucesso
              ? `A base cobre só os recortes já sincronizados do PNCP (última sincronização em ${formatarInstante(pncp.ultima_sincronizacao_sucesso)}, horário de Brasília).`
              : "A integração com o PNCP ainda não teve sincronização concluída com sucesso."}
      </p>
    </EstadoVazio>
  );
}
