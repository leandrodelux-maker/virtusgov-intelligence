"use client";

import { FunnelX, MapPinOff } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import {
  FONTE_IBGE,
  LIMITE_MUNICIPIOS,
  useIntegracoes,
  useMunicipios,
  type Municipio,
} from "@/lib/consultas";
import { formatarInstante, NAO_INFORMADO } from "@/lib/formatacao";
import { ufValida, UFS } from "@/lib/territorio";
import { useAdiado } from "@/lib/use-adiado";

const coluna = criarColunas<Municipio>();
const SEM_MUNICIPIOS: Municipio[] = [];

function texto(valor: string | null) {
  return valor ?? <span className="text-muted-foreground">{NAO_INFORMADO}</span>;
}

const COLUNAS: ColunasTabela<Municipio> = [
  coluna.accessor("nome", {
    header: "Município",
    meta: { cabecalhoDaLinha: true, classe: "min-w-40" },
    cell: (info) => (
      <Link
        href={`/municipios/${info.row.original.codigo_ibge}`}
        className="font-medium text-primary underline-offset-4 hover:underline"
      >
        {info.getValue()}
      </Link>
    ),
  }),
  coluna.accessor("codigo_ibge", {
    header: "Código IBGE",
    meta: { classe: "whitespace-nowrap tabular-nums" },
  }),
  coluna.accessor("uf", {
    header: "UF",
    cell: (info) => <abbr title={info.row.original.uf_nome}>{info.getValue()}</abbr>,
  }),
  coluna.accessor("regiao_intermediaria", {
    header: "Região intermediária",
    meta: { classe: "min-w-40" },
    cell: (info) => texto(info.getValue()),
  }),
  coluna.accessor("regiao_imediata", {
    header: "Região imediata",
    meta: { classe: "min-w-36" },
    cell: (info) => texto(info.getValue()),
  }),
  coluna.accessor("microrregiao", {
    header: "Microrregião",
    meta: { classe: "min-w-36" },
    cell: (info) => texto(info.getValue()),
  }),
  coluna.accessor((m) => m.proveniencia.coletado_em, {
    id: "proveniencia",
    header: "Proveniência",
    meta: { classe: "min-w-40" },
    cell: (info) => {
      const { fonte, coletado_em: coletadoEm } = info.row.original.proveniencia;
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
 * Municípios da base consolidada do IBGE (GET /api/v1/municipios). Busca por nome (sem
 * acentos, a partir de 2 letras) e UF, com espera curta para não consultar a cada tecla.
 * Termo e UF ficam na URL.
 */
export function ListaMunicipios() {
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const [busca, setBusca] = useState(() => params.get("busca") ?? "");
  const [uf, setUf] = useState(() => {
    const valor = (params.get("uf") ?? "").toUpperCase();
    return ufValida(valor) ? valor : "";
  });
  const buscaAdiada = useAdiado(busca.trim(), 300);
  const consulta = useMunicipios(buscaAdiada, uf);
  const integracoes = useIntegracoes();
  const ibge = integracoes.data?.find((f) => f.codigo === FONTE_IBGE);
  const municipios = consulta.data ?? SEM_MUNICIPIOS;
  const termoCurto = buscaAdiada.length === 1;

  // espelha termo e UF na URL (substitui a entrada do histórico; mantém ?ano= e afins)
  const consultaAtual = params.toString();
  useEffect(() => {
    const novos = new URLSearchParams(consultaAtual);
    if (buscaAdiada) novos.set("busca", buscaAdiada);
    else novos.delete("busca");
    if (uf) novos.set("uf", uf);
    else novos.delete("uf");
    const proxima = novos.toString();
    if (proxima !== consultaAtual) {
      router.replace(proxima ? `${caminho}?${proxima}` : caminho, { scroll: false });
    }
  }, [buscaAdiada, uf, consultaAtual, caminho, router]);

  const legenda = useMemo(
    () =>
      `Municípios brasileiros (fonte: IBGE)${buscaAdiada.length >= 2 ? ` cujo nome contém “${buscaAdiada}”` : ""}${uf ? ` na UF ${uf}` : ""}, em ordem alfabética. ${municipios.length} ${municipios.length === 1 ? "município exibido" : "municípios exibidos"}.`,
    [buscaAdiada, uf, municipios.length],
  );

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Municípios"
        titulo="Municípios brasileiros"
        descricao="Base territorial oficial do IBGE, consolidada na plataforma: código IBGE, UF e regiões geográficas."
      />

      <form
        role="search"
        aria-label="Buscar municípios"
        onSubmit={(e) => e.preventDefault()}
        className="grid gap-4 rounded-md border bg-surface p-4 sm:grid-cols-[minmax(0,1fr)_14rem] sm:p-5"
      >
        <div className="space-y-2">
          <Label htmlFor="busca-municipio">Nome do município</Label>
          <Input
            id="busca-municipio"
            type="search"
            value={busca}
            maxLength={80}
            autoComplete="off"
            aria-describedby="busca-municipio-ajuda"
            placeholder="Ex.: Moiporá"
            onChange={(e) => setBusca(e.target.value)}
          />
          <p id="busca-municipio-ajuda" className="text-xs text-muted-foreground">
            Digite ao menos 2 letras; acentos e maiúsculas são ignorados.
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="busca-uf">UF</Label>
          <Select id="busca-uf" value={uf} onChange={(e) => setUf(e.target.value)}>
            <option value="">Todas as UFs</option>
            {UFS.map((item) => (
              <option key={item.sigla} value={item.sigla}>
                {item.sigla} — {item.nome}
              </option>
            ))}
          </Select>
        </div>
      </form>

      <section aria-labelledby="municipios-resultados" className="space-y-3">
        <h2 id="municipios-resultados" className="sr-only">
          Resultados
        </h2>
        {consulta.isPending ? (
          <CarregandoTabela rotulo="Carregando municípios…" colunas={5} />
        ) : consulta.isError && !consulta.data ? (
          <EstadoErro
            erro={consulta.error}
            aoTentarNovamente={() => consulta.refetch()}
            tentando={consulta.isFetching}
          />
        ) : municipios.length === 0 ? (
          <EstadoVazio
            icone={MapPinOff}
            titulo="Nenhum município encontrado"
            acao={
              busca || uf ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setBusca("");
                    setUf("");
                  }}
                >
                  <FunnelX aria-hidden="true" />
                  Limpar filtros
                </Button>
              ) : null
            }
          >
            <p>
              {["Nenhum município", buscaAdiada ? `com “${buscaAdiada}” no nome` : null, uf ? `na UF ${uf}` : null]
                .filter(Boolean)
                .join(" ")}{" "}
              na base do IBGE. Confira a grafia ou altere a UF.
            </p>
          </EstadoVazio>
        ) : (
          <TabelaDados
            colunas={COLUNAS}
            dados={municipios}
            idDaLinha={(m) => m.codigo_ibge}
            legenda={legenda}
            rotuloRegiao="Tabela de municípios (role horizontalmente para ver todas as colunas)"
            className={consulta.isFetching ? "opacity-70 transition-opacity" : undefined}
            rodape={
              <p aria-live="polite" className="text-sm text-muted-foreground">
                {consulta.isFetching
                  ? "Atualizando…"
                  : `${municipios.length} ${municipios.length === 1 ? "município exibido" : "municípios exibidos"}`}
                {municipios.length >= LIMITE_MUNICIPIOS
                  ? ` · limite de ${LIMITE_MUNICIPIOS} por consulta; refine a busca para encontrar outros`
                  : ""}
                {termoCurto ? " · digite ao menos 2 letras para filtrar pelo nome" : ""}
              </p>
            }
          />
        )}
        <NotaFonte
          fonte={ibge?.nome ?? "IBGE — Localidades"}
          atualizadoEm={ibge ? ibge.ultima_sincronizacao_sucesso : undefined}
          rotuloAtualizacao="Última sincronização"
          cobertura="todos os municípios publicados pelo IBGE"
          documentacao={ibge?.documentacao}
        />
      </section>
    </div>
  );
}
