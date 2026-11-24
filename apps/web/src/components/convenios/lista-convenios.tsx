"use client";

import { Cable, FunnelX, SearchX } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { ValorMonetario } from "@/components/dados/valor";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import {
  FONTE_CGU,
  rotuloAutenticacao,
  rotuloStatusFonte,
  useIntegracoes,
  useVisaoGeral,
  type Integracao,
} from "@/lib/consultas";
import {
  filtrosConveniosParaParams,
  LIMITE_PADRAO_CONVENIOS,
  lerFiltrosConveniosDaUrl,
  ROTULOS_FILTRO_CONVENIOS,
  temFiltrosConvenios,
  useConvenios,
  type Convenio,
  type FiltrosConvenios,
} from "@/lib/convenios";
import { PARAMETRO_ANO } from "@/lib/exercicio";
import { formatarCnpj, formatarData, formatarInstante, NAO_INFORMADO } from "@/lib/formatacao";

import { FormularioFiltrosConvenios } from "./filtros-convenios";
import { SeloVigencia } from "./rotulos";

/** Fonte do catálogo que alimenta convênios (CGU `GET /convenios`) e a fonte por modalidade. */
const FONTE_TRANSFEREGOV = "transferegov";
const SEM_CONVENIOS: Convenio[] = [];
const coluna = criarColunas<Convenio>();

function Texto({ valor }: { valor: string | null }) {
  return valor ? <>{valor}</> : <span className="text-muted-foreground">{NAO_INFORMADO}</span>;
}

const COLUNAS: ColunasTabela<Convenio> = [
  coluna.accessor((c) => c.numero ?? c.id_externo, {
    id: "instrumento",
    header: "Instrumento",
    meta: { cabecalhoDaLinha: true, classe: "min-w-60 max-w-sm" },
    cell: (info) => {
      const convenio = info.row.original;
      return (
        <span className="block space-y-0.5">
          <Link
            href={`/convenios/${convenio.id}`}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {convenio.numero ? `Nº ${convenio.numero}` : `ID ${convenio.id_externo}`}
          </Link>
          {convenio.tipo_instrumento ? (
            <span className="block text-xs text-muted-foreground">{convenio.tipo_instrumento}</span>
          ) : null}
          <span className="line-clamp-2 block text-xs text-muted-foreground">
            {convenio.objeto ?? "Objeto não informado"}
          </span>
        </span>
      );
    },
  }),
  coluna.accessor("convenente_nome", {
    header: "Convenente e localidade",
    meta: { classe: "min-w-48" },
    cell: (info) => {
      const convenio = info.row.original;
      const { municipio_ibge: codigo, uf } = convenio;
      return (
        <span className="block">
          <Texto valor={convenio.convenente_nome} />
          {convenio.convenente_documento ? (
            <span className="block text-xs tabular-nums text-muted-foreground">
              {formatarCnpj(convenio.convenente_documento)}
            </span>
          ) : null}
          <span className="block text-xs text-muted-foreground">
            {codigo ? (
              <Link
                href={`/municipios/${codigo}`}
                className="tabular-nums text-primary underline-offset-4 hover:underline"
              >
                IBGE {codigo}
              </Link>
            ) : (
              "Município não informado"
            )}
            {` · ${uf ?? "UF não informada"}`}
          </span>
        </span>
      );
    },
  }),
  coluna.accessor("situacao", {
    header: "Situação",
    meta: { classe: "min-w-28" },
    cell: (info) => <Texto valor={info.getValue()} />,
  }),
  coluna.accessor("vigencia_fim", {
    header: "Vigência",
    meta: { classe: "min-w-44" },
    cell: (info) => {
      const c = info.row.original;
      return (
        <span className="block space-y-1">
          <span className="block whitespace-nowrap text-xs">
            {formatarData(c.vigencia_inicio)} a {formatarData(c.vigencia_fim)}
          </span>
          <SeloVigencia dias={c.dias_para_fim_vigencia} inconsistentes={c.datas_inconsistentes} />
        </span>
      );
    },
  }),
  coluna.accessor("valor_total", {
    header: "Valor total",
    meta: { numerico: true },
    cell: (info) => <ValorMonetario valor={info.getValue()} />,
  }),
  coluna.accessor("valor_liberado", {
    header: "Valor liberado",
    meta: { numerico: true },
    cell: (info) => <ValorMonetario valor={info.getValue()} />,
  }),
  coluna.accessor("valor_contrapartida", {
    header: "Contrapartida",
    meta: { numerico: true },
    cell: (info) => <ValorMonetario valor={info.getValue()} />,
  }),
  coluna.accessor("coletado_em", {
    header: "Proveniência",
    meta: { classe: "min-w-36" },
    cell: (info) => {
      const { fonte, coletado_em: coletadoEm } = info.row.original;
      return (
        <span className="block text-xs leading-5 text-muted-foreground">
          <span className="block text-foreground">{fonte}</span>
          {coletadoEm ? (
            <>
              Coletado em <time dateTime={coletadoEm}>{formatarInstante(coletadoEm)}</time>
            </>
          ) : (
            "Coleta não informada"
          )}
        </span>
      );
    },
  }),
];

/**
 * Convênios e instrumentos (GET /api/v1/convenios). Filtros na URL; a API não pagina e devolve
 * até o limite escolhido, ordenado pelo fim da vigência (mais recente primeiro).
 */
export function ListaConvenios() {
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const chaveUrl = params.toString();
  const { filtros, invalidos } = useMemo(
    () => lerFiltrosConveniosDaUrl(new URLSearchParams(chaveUrl)),
    [chaveUrl],
  );
  const chaveFiltros = filtrosConveniosParaParams(filtros).toString();
  const consulta = useConvenios(filtros);
  const integracoes = useIntegracoes();
  const visao = useVisaoGeral();
  const cgu = integracoes.data?.find((f) => f.codigo === FONTE_CGU);
  const transferegov = integracoes.data?.find((f) => f.codigo === FONTE_TRANSFEREGOV);
  const convenios = consulta.data ?? SEM_CONVENIOS;
  const limite = filtros.limit ?? LIMITE_PADRAO_CONVENIOS;

  function aplicar(novos: FiltrosConvenios) {
    const consultaUrl = filtrosConveniosParaParams(novos);
    // o exercício do cabeçalho (?ano=) segue nos links, mesmo sem filtrar convênios
    const ano = new URLSearchParams(chaveUrl).get(PARAMETRO_ANO);
    if (ano) consultaUrl.set(PARAMETRO_ANO, ano);
    const texto = consultaUrl.toString();
    router.replace(texto ? `${caminho}?${texto}` : caminho, { scroll: false });
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Convênios"
        titulo="Convênios e instrumentos"
        descricao={
          <>
            Instrumentos de transferência da base consolidada: vigência, valores, contrapartida e
            marcos. O valor liberado refere-se a repasses da União registrados pela fonte; a
            execução local é acompanhada nos dossiês da organização.
          </>
        }
      />

      {invalidos.length > 0 ? (
        <Alert variant="aviso" titulo="Alguns parâmetros da URL foram ignorados">
          Valores inválidos para:{" "}
          {invalidos.map((campo) => ROTULOS_FILTRO_CONVENIOS[campo]).join(", ")}.
        </Alert>
      ) : null}

      <FormularioFiltrosConvenios
        key={chaveFiltros}
        filtros={filtros}
        organizacao={visao.data?.organizacao}
        aoAplicar={aplicar}
      />

      <section aria-labelledby="convenios-resultados" className="space-y-3">
        <h2 id="convenios-resultados" className="sr-only">
          Resultados
        </h2>
        {consulta.isPending ? (
          <CarregandoTabela rotulo="Carregando convênios…" colunas={6} />
        ) : consulta.isError && !consulta.data ? (
          <EstadoErro
            erro={consulta.error}
            aoTentarNovamente={() => consulta.refetch()}
            tentando={consulta.isFetching}
          />
        ) : convenios.length === 0 ? (
          <ConveniosVazio
            comFiltros={temFiltrosConvenios(filtros)}
            cgu={cgu}
            transferegov={transferegov}
            statusIndisponivel={integracoes.isError}
            aoLimpar={() => aplicar({ limit: filtros.limit })}
          />
        ) : (
          <>
            <TabelaDados
              colunas={COLUNAS}
              dados={convenios}
              idDaLinha={(c) => c.id}
              legenda={
                <>
                  Convênios e instrumentos da base consolidada, do fim de vigência mais recente
                  para o mais antigo. Valores distintos, nunca somados; “Não informado” = ausente
                  na fonte. {convenios.length}{" "}
                  {convenios.length === 1 ? "instrumento exibido" : "instrumentos exibidos"}.
                </>
              }
              rotuloRegiao="Tabela de convênios (role horizontalmente para ver todas as colunas)"
              rodape={
                <p aria-live="polite" className="text-sm text-muted-foreground">
                  {convenios.length >= limite
                    ? `A lista exibe até ${limite} instrumentos e pode haver mais: refine os filtros ou aumente o limite.`
                    : "Fim da lista."}
                </p>
              }
            />
            {consulta.isFetching ? (
              <p role="status" className="text-xs text-muted-foreground">
                Atualizando…
              </p>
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

/** Estado vazio honesto: explica a ausência com o status real das integrações (CGU). */
function ConveniosVazio({
  comFiltros,
  cgu,
  transferegov,
  statusIndisponivel,
  aoLimpar,
}: {
  comFiltros: boolean;
  cgu: Integracao | undefined;
  transferegov: Integracao | undefined;
  statusIndisponivel: boolean;
  aoLimpar: () => void;
}) {
  const linkCentral = (
    <Link href="/integracoes" className={buttonVariants({ variant: "secondary", size: "sm" })}>
      <Cable aria-hidden="true" />
      Ver a Central de integrações
    </Link>
  );
  const limpar = comFiltros ? (
    <Button variant="ghost" size="sm" onClick={aoLimpar}>
      <FunnelX aria-hidden="true" />
      Limpar filtros
    </Button>
  ) : null;

  if (comFiltros && cgu?.status === "ativo") {
    return (
      <EstadoVazio
        icone={SearchX}
        titulo="Nenhum convênio corresponde aos filtros"
        acao={limpar}
      >
        <p>Revise os filtros aplicados ou amplie a busca.</p>
      </EstadoVazio>
    );
  }

  if (!cgu) {
    return (
      <EstadoVazio
        titulo={comFiltros ? "Nenhum convênio encontrado" : "Nenhum convênio na base consolidada"}
        acao={
          <>
            {linkCentral}
            {limpar}
          </>
        }
      >
        <p>
          {statusIndisponivel
            ? "Não foi possível consultar agora o status da integração com a CGU, origem dos convênios."
            : "A fonte de convênios (CGU) não consta do catálogo de integrações."}
        </p>
      </EstadoVazio>
    );
  }

  if (cgu.status !== "ativo") {
    return (
      <EstadoVazio
        titulo="Nenhum convênio na base consolidada"
        acao={
          <>
            {linkCentral}
            {limpar}
          </>
        }
      >
        <p>
          Os convênios vêm da integração <strong className="text-foreground">{cgu.nome}</strong>,
          que está com status{" "}
          <strong className="text-foreground">“{rotuloStatusFonte(cgu.status)}”</strong>{" "}
          (autenticação: {rotuloAutenticacao(cgu.autenticacao)}).
        </p>
        <p>
          Enquanto a integração não for ativada e sincronizada, a lista permanece vazia: nenhum
          dado é exibido sem fonte oficial.
        </p>
        {transferegov && transferegov.status !== "ativo" ? (
          <p>
            A integração {transferegov.nome}, para instrumentos por modalidade, também está “
            {rotuloStatusFonte(transferegov.status)}”.
          </p>
        ) : null}
        {cgu.observacoes ? <p>Observação do catálogo: {cgu.observacoes}</p> : null}
      </EstadoVazio>
    );
  }

  return (
    <EstadoVazio
      titulo={comFiltros ? "Nenhum convênio corresponde aos filtros" : "Nenhum convênio sincronizado ainda"}
      acao={
        <>
          {linkCentral}
          {limpar}
        </>
      }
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
