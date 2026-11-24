"use client";

import { Building2, FunnelX, Settings2 } from "lucide-react";
import { useMemo, useState } from "react";

import { CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { SeloSituacao } from "@/components/configuracoes/rotulos";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialogo } from "@/components/ui/dialogo";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { formatarCnpj, formatarDecimal, formatarInteiro, normalizarTexto } from "@/lib/formatacao";
import {
  useAssinaturasAdmin,
  useOrganizacoesAdmin,
  type AssinaturaAdmin,
  type OrganizacaoAdmin,
} from "@/lib/plataforma";
import { descreverStatusOrganizacao, rotuloTipo } from "@/lib/regras-saas";

import { GerenciarOrganizacao } from "./gerenciar-organizacao";

interface Linha {
  organizacao: OrganizacaoAdmin;
  assinatura: AssinaturaAdmin | undefined;
  carregando: boolean;
  falhou: boolean;
}

const coluna = criarColunas<Linha>();

function colunas(aoGerenciar: (o: OrganizacaoAdmin) => void): ColunasTabela<Linha> {
  return [
    coluna.accessor((l) => l.organizacao.nome, {
      id: "organizacao",
      header: "Organização",
      meta: { cabecalhoDaLinha: true, classe: "min-w-56" },
      cell: (info) => {
        const o = info.row.original.organizacao;
        return (
          <span className="block">
            <span className="block font-medium">{o.nome}</span>
            <span className="block text-xs text-muted-foreground">
              {rotuloTipo(o.tipo)} · <code>{o.slug}</code>
            </span>
          </span>
        );
      },
    }),
    coluna.accessor((l) => l.organizacao.cnpj, {
      id: "cnpj",
      header: "CNPJ",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => (info.getValue() ? formatarCnpj(info.getValue()) : <span className="text-muted-foreground">—</span>),
    }),
    coluna.accessor((l) => l.organizacao.status, {
      id: "situacao",
      header: "Situação",
      meta: { classe: "min-w-36" },
      cell: (info) => {
        const a = info.row.original.assinatura;
        return (
          <span className="flex flex-col items-start gap-1">
            <SeloSituacao descricao={descreverStatusOrganizacao(info.getValue())} />
            {a?.encerramento_solicitado_em && !a.encerrada_em ? <Badge variant="aviso">Encerramento solicitado</Badge> : null}
          </span>
        );
      },
    }),
    coluna.display({
      id: "plano",
      header: "Plano",
      meta: { classe: "min-w-32" },
      cell: (info) => {
        const { assinatura, carregando, falhou } = info.row.original;
        if (carregando) return <span className="text-muted-foreground">Carregando…</span>;
        if (falhou || !assinatura) return <span className="text-muted-foreground">Indisponível</span>;
        return (
          <span className="block">
            {assinatura.plano.nome}
            <span className="block text-xs text-muted-foreground">({assinatura.plano.codigo})</span>
          </span>
        );
      },
    }),
    coluna.display({
      id: "uso",
      header: "Uso (membros · dossiês · armazenamento)",
      meta: { classe: "min-w-56" },
      cell: (info) => {
        const a = info.row.original.assinatura;
        if (!a) return <span className="text-muted-foreground">—</span>;
        return (
          <span className="block space-y-1 text-xs">
            <span className="block tabular-nums">
              {formatarInteiro(a.uso.membros)}/{formatarInteiro(a.plano.max_membros)} membros ·{" "}
              {formatarInteiro(a.uso.dossies)}/{formatarInteiro(a.plano.max_dossies)} dossiês ·{" "}
              {formatarDecimal(a.uso.armazenamento_mb)}/{formatarInteiro(a.plano.max_armazenamento_mb)} MB
            </span>
            {a.acima_do_limite.length > 0 ? (
              <Badge variant="erro">Acima do limite: {a.acima_do_limite.length}</Badge>
            ) : null}
          </span>
        );
      },
    }),
    coluna.display({
      id: "acoes",
      header: "Ações",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => {
        const o = info.row.original.organizacao;
        return (
          <Button variant="secondary" size="sm" onClick={() => aoGerenciar(o)} aria-label={`Gerenciar ${o.nome}`}>
            <Settings2 aria-hidden="true" />
            Gerenciar
          </Button>
        );
      },
    }),
  ];
}

export function AbaOrganizacoes() {
  const organizacoes = useOrganizacoesAdmin();
  const [busca, setBusca] = useState("");
  const [gerenciando, setGerenciando] = useState<OrganizacaoAdmin | null>(null);
  const lista = useMemo(() => organizacoes.data ?? [], [organizacoes.data]);
  const assinaturas = useAssinaturasAdmin(lista.map((o) => o.id));
  const definicao = useMemo(() => colunas(setGerenciando), []);

  if (organizacoes.isPending) return <CarregandoTabela rotulo="Carregando as organizações…" colunas={6} />;
  if (organizacoes.isError && !organizacoes.data) {
    return <EstadoErro erro={organizacoes.error} aoTentarNovamente={() => organizacoes.refetch()} tentando={organizacoes.isFetching} />;
  }

  const termo = normalizarTexto(busca);
  const linhas: Linha[] = lista
    .map((organizacao, i) => ({
      organizacao,
      assinatura: assinaturas[i]?.data,
      carregando: Boolean(assinaturas[i]?.isPending),
      falhou: Boolean(assinaturas[i]?.isError),
    }))
    .filter(
      ({ organizacao: o }) =>
        !termo || [o.nome, o.slug, o.cnpj ?? ""].some((t) => normalizarTexto(t).includes(termo)),
    );

  return (
    <div className="space-y-4">
      <div className="max-w-sm space-y-2">
        <Label htmlFor="admin-busca-organizacao">Filtrar por nome, identificador ou CNPJ</Label>
        <Input id="admin-busca-organizacao" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      {lista.length === 0 ? (
        <EstadoVazio icone={Building2} titulo="Nenhuma organização cadastrada">
          <p>Organizações são criadas ao aprovar uma solicitação de acesso.</p>
        </EstadoVazio>
      ) : linhas.length === 0 ? (
        <EstadoVazio
          titulo="Nenhuma organização corresponde ao filtro"
          acao={
            <Button variant="secondary" size="sm" onClick={() => setBusca("")}>
              <FunnelX aria-hidden="true" />
              Limpar filtro
            </Button>
          }
        />
      ) : (
        <TabelaDados
          colunas={definicao}
          dados={linhas}
          idDaLinha={(l) => l.organizacao.id}
          legenda={`Organizações da plataforma (${formatarInteiro(linhas.length)}), com plano e uso de cada uma`}
          rotuloRegiao="Tabela de organizações"
        />
      )}
      <NotaFonte
        fonte="cadastro da plataforma VirtusGov (uma consulta de plano e uso por organização)"
        atualizadoEm={new Date(organizacoes.dataUpdatedAt).toISOString()}
        rotuloAtualizacao="Consultado em"
      />

      <Dialogo
        aberto={gerenciando !== null}
        aoFechar={() => setGerenciando(null)}
        titulo={gerenciando?.nome ?? "Organização"}
        descricao={gerenciando ? `${rotuloTipo(gerenciando.tipo)} · identificador ${gerenciando.slug}` : undefined}
        posicao="direita"
      >
        {gerenciando ? <GerenciarOrganizacao organizacao={gerenciando} /> : null}
      </Dialogo>
    </div>
  );
}
