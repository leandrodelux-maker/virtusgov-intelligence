"use client";

import { Cable, Funnel, FunnelX, MapPin, SearchX } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";

import { CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { ValorMonetario } from "@/components/dados/valor";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { Campo } from "@/components/ui/text-field";
import { FONTE_PNCP, useContratacoes, type Contratacao } from "@/lib/compras";
import { rotuloStatusFonte, useIntegracoes, useVisaoGeral, type Integracao } from "@/lib/consultas";
import { PARAMETRO_ANO } from "@/lib/exercicio";
import {
  filtrosContratacoesParaParams,
  LIMITE_PADRAO_CONTRATACOES,
  LIMITES_CONTRATACOES,
  validarFiltrosContratacoes,
  type FiltrosContratacoes,
} from "@/lib/filtros-compras";
import { formatarInstante, formatarInteiro, NAO_INFORMADO } from "@/lib/formatacao";
import { UFS } from "@/lib/territorio";

import { NavegacaoCompras } from "./navegacao-compras";

const coluna = criarColunas<Contratacao>();
const ROTULOS: Record<string, string> = {
  municipio_ibge: "Município (código IBGE)",
  uf: "UF",
  limit: "Exibir até",
};
const SEM_CONTRATACOES: Contratacao[] = [];

function Texto({ valor }: { valor: string | null }) {
  return valor ? <>{valor}</> : <span className="text-muted-foreground">{NAO_INFORMADO}</span>;
}

function colunas(fonte: string): ColunasTabela<Contratacao> {
  return [
    coluna.accessor("objeto", {
      header: "Contratação",
      meta: { cabecalhoDaLinha: true, classe: "min-w-64 max-w-md" },
      cell: (info) => {
        const c = info.row.original;
        return (
          <span className="block space-y-0.5">
            <span className="line-clamp-3 block font-medium">{c.objeto ?? "Objeto não informado"}</span>
            <span className="block text-xs text-muted-foreground">
              {c.numero ? `Nº ${c.numero}/${c.ano}` : `Exercício ${c.ano}`}
            </span>
          </span>
        );
      },
    }),
    coluna.accessor("orgao", {
      header: "Órgão e local",
      meta: { classe: "min-w-48" },
      cell: (info) => {
        const c = info.row.original;
        return (
          <span className="block">
            <Texto valor={c.orgao} />
            <span className="block text-xs text-muted-foreground">
              {c.municipio_ibge ? (
                <Link
                  href={`/municipios/${c.municipio_ibge}`}
                  className="tabular-nums text-primary underline-offset-4 hover:underline"
                >
                  IBGE {c.municipio_ibge}
                </Link>
              ) : (
                "Município não informado"
              )}
              {` · ${c.uf ?? "UF não informada"}`}
            </span>
          </span>
        );
      },
    }),
    coluna.accessor("modalidade", {
      header: "Modalidade e situação",
      meta: { classe: "min-w-40" },
      cell: (info) => {
        const c = info.row.original;
        return (
          <span className="block">
            <Texto valor={c.modalidade} />
            <span className="block text-xs text-muted-foreground">
              {c.situacao ?? "Situação não informada"}
            </span>
          </span>
        );
      },
    }),
    coluna.accessor("publicado_em", {
      header: "Publicação no PNCP",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => {
        const valor = info.getValue();
        return valor ? (
          <time dateTime={valor}>{formatarInstante(valor)}</time>
        ) : (
          <span className="text-muted-foreground">{NAO_INFORMADO}</span>
        );
      },
    }),
    coluna.accessor("itens", {
      header: "Itens na base",
      meta: { numerico: true },
      cell: (info) => formatarInteiro(info.getValue()),
    }),
    coluna.accessor("valor_estimado", {
      header: "Valor total estimado",
      meta: { numerico: true },
      cell: (info) => <ValorMonetario valor={info.getValue()} />,
    }),
    coluna.accessor("valor_homologado", {
      header: "Valor total homologado",
      meta: { numerico: true },
      cell: (info) => <ValorMonetario valor={info.getValue()} />,
    }),
    coluna.accessor("numero_controle_pncp", {
      header: "Proveniência",
      meta: { classe: "min-w-52" },
      cell: (info) => (
        <span className="block text-xs leading-5 text-muted-foreground">
          <span className="block text-foreground">{fonte}</span>
          Número de controle PNCP:{" "}
          <span className="break-all tabular-nums text-foreground">{info.getValue()}</span>
        </span>
      ),
    }),
  ];
}

/**
 * Contratações publicadas no PNCP (GET /api/v1/contratacoes), da base consolidada: a API não
 * pagina e devolve as mais recentes até o limite. O número de controle PNCP identifica cada
 * contratação na fonte oficial.
 */
export function ListaContratacoes() {
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const chaveUrl = params.toString();
  const { filtros, invalidos } = useMemo(() => {
    const p = new URLSearchParams(chaveUrl);
    const { filtros: f, erros } = validarFiltrosContratacoes({
      municipio_ibge: p.get("municipio_ibge") ?? undefined,
      uf: p.get("uf") ?? undefined,
      limit: p.get("limit") ?? undefined,
    });
    return { filtros: f, invalidos: Object.keys(erros) };
  }, [chaveUrl]);
  const consulta = useContratacoes(filtros);
  const integracoes = useIntegracoes();
  const visao = useVisaoGeral();
  const pncp = integracoes.data?.find((f) => f.codigo === FONTE_PNCP);
  const contratacoes = consulta.data ?? SEM_CONTRATACOES;
  const limite = filtros.limit ?? LIMITE_PADRAO_CONTRATACOES;
  const nomeFonte = pncp?.nome ?? "PNCP — API de consulta";
  const colunasTabela = useMemo(() => colunas(nomeFonte), [nomeFonte]);
  const temFiltros = Boolean(filtros.municipio_ibge || filtros.uf);

  function aplicar(novos: FiltrosContratacoes) {
    const consultaUrl = filtrosContratacoesParaParams(novos);
    const ano = new URLSearchParams(chaveUrl).get(PARAMETRO_ANO);
    if (ano) consultaUrl.set(PARAMETRO_ANO, ano);
    const texto = consultaUrl.toString();
    router.replace(texto ? `${caminho}?${texto}` : caminho, { scroll: false });
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Compras e preços"
        titulo="Contratações publicadas no PNCP"
        descricao={
          <>
            Contratações da base consolidada, sincronizadas do Portal Nacional de Contratações
            Públicas, da publicação mais recente para a mais antiga. Valores estimados e
            homologados são grandezas distintas, nunca somadas.
          </>
        }
      />
      <NavegacaoCompras />

      {invalidos.length > 0 ? (
        <Alert variant="aviso" titulo="Alguns parâmetros da URL foram ignorados">
          Valores inválidos para: {invalidos.map((campo) => ROTULOS[campo] ?? campo).join(", ")}.
        </Alert>
      ) : null}

      <FiltrosContratacoesForm
        key={filtrosContratacoesParaParams(filtros).toString()}
        filtros={filtros}
        municipio={visao.data?.organizacao?.municipio ?? null}
        aoAplicar={aplicar}
      />

      <section aria-labelledby="contratacoes-resultados" className="space-y-3">
        <h2 id="contratacoes-resultados" className="sr-only">
          Resultados
        </h2>
        {consulta.isPending ? (
          <CarregandoTabela rotulo="Carregando contratações…" colunas={6} />
        ) : consulta.isError && !consulta.data ? (
          <EstadoErro
            erro={consulta.error}
            aoTentarNovamente={() => consulta.refetch()}
            tentando={consulta.isFetching}
          />
        ) : contratacoes.length === 0 ? (
          <ContratacoesVazio
            pncp={pncp}
            comFiltros={temFiltros}
            statusIndisponivel={integracoes.isError}
            aoLimpar={() => aplicar({ limit: filtros.limit })}
          />
        ) : (
          <TabelaDados
            colunas={colunasTabela}
            dados={contratacoes}
            idDaLinha={(c) => c.numero_controle_pncp}
            legenda={
              <>
                Contratações do PNCP na base consolidada, da publicação mais recente para a mais
                antiga; horários de Brasília; “Não informado” = ausente na fonte.{" "}
                {formatarInteiro(contratacoes.length)}{" "}
                {contratacoes.length === 1 ? "contratação exibida" : "contratações exibidas"}.
              </>
            }
            rotuloRegiao="Tabela de contratações (role horizontalmente para ver todas as colunas)"
            rodape={
              <p aria-live="polite" className="text-sm text-muted-foreground">
                {contratacoes.length >= limite
                  ? `A lista exibe até ${limite} contratações e pode haver mais: refine os filtros ou aumente o limite.`
                  : "Fim da lista."}
              </p>
            }
          />
        )}
        <NotaFonte
          fonte={nomeFonte}
          atualizadoEm={pncp ? pncp.ultima_sincronizacao_sucesso : undefined}
          rotuloAtualizacao="Última sincronização"
          cobertura="recortes por município e período já sincronizados"
          documentacao={pncp?.documentacao}
        />
      </section>
    </div>
  );
}

function FiltrosContratacoesForm({
  filtros,
  municipio,
  aoAplicar,
}: {
  filtros: FiltrosContratacoes;
  municipio: { codigo_ibge: string; nome: string; uf: string } | null;
  aoAplicar: (filtros: FiltrosContratacoes) => void;
}) {
  const [valores, setValores] = useState({
    municipio_ibge: filtros.municipio_ibge ?? "",
    uf: filtros.uf ?? "",
    limit: String(filtros.limit ?? LIMITE_PADRAO_CONTRATACOES),
  });
  const [erros, setErros] = useState<Partial<Record<keyof FiltrosContratacoes, string>>>({});
  const formulario = useRef<HTMLFormElement>(null);

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarFiltrosContratacoes(valores);
    setErros(resultado.erros);
    const primeiro = (["municipio_ibge", "uf", "limit"] as const).find((c) => resultado.erros[c]);
    if (primeiro) {
      formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus();
      return;
    }
    aoAplicar(resultado.filtros);
  }

  return (
    <form
      ref={formulario}
      role="search"
      aria-label="Filtros de contratações"
      noValidate
      onSubmit={enviar}
      className="space-y-4 rounded-md border bg-surface p-4 sm:p-5"
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo id="contratacoes-municipio" rotulo="Município (código IBGE)" erro={erros.municipio_ibge}>
          {(controle) => (
            <Input
              {...controle}
              name="municipio_ibge"
              value={valores.municipio_ibge}
              inputMode="numeric"
              autoComplete="off"
              maxLength={7}
              placeholder="7 dígitos"
              onChange={(e) => {
                setValores((v) => ({ ...v, municipio_ibge: e.target.value }));
                if (erros.municipio_ibge) setErros((a) => ({ ...a, municipio_ibge: undefined }));
              }}
            />
          )}
        </Campo>
        <Campo id="contratacoes-uf" rotulo="UF" erro={erros.uf}>
          {(controle) => (
            <Select
              {...controle}
              name="uf"
              value={valores.uf}
              onChange={(e) => setValores((v) => ({ ...v, uf: e.target.value }))}
            >
              <option value="">Todas as UFs</option>
              {UFS.map((uf) => (
                <option key={uf.sigla} value={uf.sigla}>
                  {uf.sigla} — {uf.nome}
                </option>
              ))}
            </Select>
          )}
        </Campo>
        <Campo id="contratacoes-limite" rotulo="Exibir até" erro={erros.limit}>
          {(controle) => (
            <Select
              {...controle}
              name="limit"
              value={valores.limit}
              onChange={(e) => setValores((v) => ({ ...v, limit: e.target.value }))}
            >
              {LIMITES_CONTRATACOES.map((limite) => (
                <option key={limite} value={limite}>
                  {limite} contratações
                </option>
              ))}
            </Select>
          )}
        </Campo>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit">
          <Funnel aria-hidden="true" />
          Aplicar filtros
        </Button>
        {filtros.municipio_ibge || filtros.uf ? (
          <Button variant="secondary" onClick={() => aoAplicar({ limit: filtros.limit })}>
            <FunnelX aria-hidden="true" />
            Limpar filtros
          </Button>
        ) : null}
        {municipio ? (
          <Button
            variant="secondary"
            size="sm"
            className="h-auto min-h-9 max-w-full shrink whitespace-normal py-1.5 text-left aria-pressed:border-primary aria-pressed:bg-primary/10"
            aria-pressed={filtros.municipio_ibge === municipio.codigo_ibge}
            onClick={() => aoAplicar({ ...filtros, municipio_ibge: municipio.codigo_ibge })}
          >
            <MapPin aria-hidden="true" />
            Usar município da organização: {municipio.nome} — {municipio.uf}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function ContratacoesVazio({
  pncp,
  comFiltros,
  statusIndisponivel,
  aoLimpar,
}: {
  pncp: Integracao | undefined;
  comFiltros: boolean;
  statusIndisponivel: boolean;
  aoLimpar: () => void;
}) {
  return (
    <EstadoVazio
      icone={SearchX}
      titulo={comFiltros ? "Nenhuma contratação corresponde aos filtros" : "Nenhuma contratação na base consolidada"}
      acao={
        <>
          <Link href="/integracoes" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Cable aria-hidden="true" />
            Ver a Central de integrações
          </Link>
          {comFiltros ? (
            <Button variant="ghost" size="sm" onClick={aoLimpar}>
              <FunnelX aria-hidden="true" />
              Limpar filtros
            </Button>
          ) : null}
        </>
      }
    >
      <p>
        {statusIndisponivel || !pncp
          ? "Não foi possível consultar agora o status da integração com o PNCP."
          : pncp.status !== "ativo"
            ? `A integração ${pncp.nome} está com status “${rotuloStatusFonte(pncp.status)}”.`
            : pncp.ultima_sincronizacao_sucesso
              ? `Só os recortes já sincronizados aparecem aqui (última sincronização em ${formatarInstante(pncp.ultima_sincronizacao_sucesso)}, horário de Brasília). Um recorte sem publicações no PNCP também resulta em lista vazia.`
              : "A integração com o PNCP ainda não teve sincronização concluída com sucesso."}
      </p>
    </EstadoVazio>
  );
}
