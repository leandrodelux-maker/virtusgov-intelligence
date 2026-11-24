"use client";

import { CircleCheck, CircleDashed, Lock, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { BaixarArquivo } from "@/components/dados/baixar-arquivo";
import { CarregandoBloco, CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { podeAdministrarOrganizacao, useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { ErroApi } from "@/lib/api";
import { URL_EXPORTACAO, useAssinatura, useFaturas, useImplantacao, type Fatura } from "@/lib/conta";
import {
  formatarData,
  formatarInstante,
  formatarMesAno,
  formatarMoeda,
  hojeEmBrasilia,
} from "@/lib/formatacao";
import { descreverStatusFatura } from "@/lib/regras-saas";

import { ResumoAssinatura } from "./resumo-assinatura";
import { SeloSituacao } from "./rotulos";

const FONTE_CONTA = "cadastro da plataforma VirtusGov (plano, cobrança e uso calculados no banco)";

// ------------------------------------------------------------------ assinatura e uso

export function AbaAssinatura() {
  const sessao = useSessaoAtiva();
  const admin = podeAdministrarOrganizacao(sessao);
  const assinatura = useAssinatura();

  if (assinatura.isPending) return <CarregandoBloco rotulo="Carregando o plano e o uso…" />;
  if (assinatura.isError && !assinatura.data) {
    const restrito =
      !admin && assinatura.error instanceof ErroApi && [403, 404].includes(assinatura.error.status);
    return restrito ? (
      <EstadoVazio icone={Lock} titulo="Plano e uso visíveis só para a administração da organização">
        <p>Fale com o administrador da sua organização para saber o plano contratado e os limites.</p>
      </EstadoVazio>
    ) : (
      <EstadoErro erro={assinatura.error} aoTentarNovamente={() => assinatura.refetch()} tentando={assinatura.isFetching} />
    );
  }
  return (
    <div className="space-y-4">
      <ResumoAssinatura assinatura={assinatura.data} />
      <NotaFonte
        fonte={FONTE_CONTA}
        atualizadoEm={new Date(assinatura.dataUpdatedAt).toISOString()}
        rotuloAtualizacao="Consultado em"
        cobertura="organização ativa; mudanças de plano são feitas pela administração da plataforma"
      />
    </div>
  );
}

// ------------------------------------------------------------------ faturas (BRL)

const coluna = criarColunas<Fatura>();

function colunasFaturas(hoje: string): ColunasTabela<Fatura> {
  return [
    coluna.accessor("mes_referencia", {
      header: "Mês de referência",
      meta: { cabecalhoDaLinha: true, classe: "whitespace-nowrap" },
      cell: (info) => formatarMesAno(info.getValue()),
    }),
    coluna.accessor("valor_brl", {
      header: "Valor (BRL)",
      meta: { numerico: true, classe: "whitespace-nowrap" },
      cell: (info) => formatarMoeda(info.getValue()),
    }),
    coluna.accessor("vencimento", {
      header: "Vencimento",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => formatarData(info.getValue()),
    }),
    coluna.accessor("status", {
      header: "Situação",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => <SeloSituacao descricao={descreverStatusFatura(info.row.original, hoje)} />,
    }),
    coluna.accessor("paga_em", {
      header: "Pagamento",
      meta: { classe: "min-w-40" },
      cell: (info) => {
        const fatura = info.row.original;
        if (!fatura.paga_em) return <span className="text-muted-foreground">—</span>;
        return (
          <span className="block">
            <time dateTime={fatura.paga_em}>{formatarInstante(fatura.paga_em)}</time>
            {fatura.referencia_pagamento ? (
              <span className="block break-all text-xs text-muted-foreground">Ref.: {fatura.referencia_pagamento}</span>
            ) : null}
          </span>
        );
      },
    }),
    coluna.accessor("observacao", {
      header: "Observação",
      meta: { classe: "min-w-48" },
      cell: (info) => info.getValue() ?? <span className="text-muted-foreground">—</span>,
    }),
  ];
}

export function AbaFaturas() {
  const faturas = useFaturas(true);
  const hoje = hojeEmBrasilia();
  const colunas = useMemo(() => colunasFaturas(hoje), [hoje]);

  if (faturas.isPending) return <CarregandoTabela rotulo="Carregando as faturas…" colunas={6} linhas={3} />;
  if (faturas.isError && !faturas.data) {
    return <EstadoErro erro={faturas.error} aoTentarNovamente={() => faturas.refetch()} tentando={faturas.isFetching} />;
  }
  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">
        A cobrança é manual: as faturas são lançadas e baixadas pela administração da plataforma. Valores em reais
        (BRL); vencimentos pela data de Brasília.
      </p>
      {faturas.data.length === 0 ? (
        <EstadoVazio icone={ReceiptText} titulo="Nenhuma fatura lançada">
          <p>Quando houver cobrança, as faturas aparecem aqui com valor, vencimento e situação.</p>
        </EstadoVazio>
      ) : (
        <TabelaDados
          colunas={colunas}
          dados={faturas.data}
          idDaLinha={(f) => f.id}
          legenda="Faturas da organização (até 60 meses), em reais (BRL)"
          rotuloRegiao="Tabela de faturas"
        />
      )}
      <NotaFonte
        fonte={FONTE_CONTA}
        atualizadoEm={new Date(faturas.dataUpdatedAt).toISOString()}
        rotuloAtualizacao="Consultado em"
      />
    </div>
  );
}

// ------------------------------------------------------------------ implantação

/** Atalhos para as etapas que têm tela (pelos nomes devolvidos pela API; sem nome conhecido, sem atalho). */
const ATALHOS: Record<string, { href: string; rotulo: string }> = {
  Marca: { href: "/configuracoes?aba=marca", rotulo: "Definir a marca" },
  "Primeiro dossiê": { href: "/dossies", rotulo: "Abrir dossiês" },
  "Política de IA": { href: "/assistente?aba=configuracao", rotulo: "Abrir a política de IA" },
  Alertas: { href: "/alertas?aba=assinaturas", rotulo: "Assinar alertas" },
};

export function AbaImplantacao() {
  const implantacao = useImplantacao();
  if (implantacao.isPending) return <CarregandoBloco rotulo="Carregando o checklist de implantação…" />;
  if (implantacao.isError && !implantacao.data) {
    return (
      <EstadoErro erro={implantacao.error} aoTentarNovamente={() => implantacao.refetch()} tentando={implantacao.isFetching} />
    );
  }
  const etapas = implantacao.data;
  const concluidas = etapas.filter((e) => e.concluida).length;
  return (
    <div className="space-y-4">
      <p className="text-sm font-medium" role="status">
        {concluidas} de {etapas.length} etapas concluídas
      </p>
      <ol className="divide-y rounded-md border bg-surface">
        {etapas.map((etapa) => {
          const atalho = ATALHOS[etapa.etapa];
          return (
            <li key={etapa.etapa} className="flex gap-3 px-4 py-3">
              {etapa.concluida ? (
                <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
              ) : (
                <CircleDashed className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-sm font-semibold">
                  {etapa.etapa}{" "}
                  <span className={etapa.concluida ? "font-medium text-success" : "font-normal text-muted-foreground"}>
                    — {etapa.concluida ? "concluída" : "pendente"}
                  </span>
                </p>
                <p className="text-sm leading-6 text-muted-foreground">{etapa.detalhe}</p>
                {atalho && !etapa.concluida ? (
                  <Link href={atalho.href} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                    {atalho.rotulo}
                  </Link>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
      <NotaFonte
        fonte="situação atual da organização no VirtusGov"
        atualizadoEm={new Date(implantacao.dataUpdatedAt).toISOString()}
        rotuloAtualizacao="Consultado em"
      />
    </div>
  );
}

// ------------------------------------------------------------------ exportação

const CONTEUDO_EXPORTACAO = [
  "Dossiês, documentos e versões (com o arquivo de cada versão)",
  "Planos de trabalho, metas, elementos de despesa e matriz de elegibilidade",
  "Lançamentos locais e conciliações",
  "Buscas salvas e publicações do portal",
  "Perguntas ao assistente IA, respostas, custos e revisões",
  "Membros da organização (e-mail, nome, papel e situação)",
  "Manifesto com o SHA-256 de cada arquivo do pacote",
];

export function AbaExportacao() {
  const nome = `virtusgov-exportacao-${hojeEmBrasilia().replaceAll("-", "")}.zip`;
  return (
    <div className="space-y-5">
      <p className="text-sm leading-6">
        Gera um arquivo ZIP com os dados privados da organização em JSON e os arquivos dos documentos, para guarda
        própria ou migração. A exportação fica registrada na auditoria.
      </p>
      <div className="space-y-2">
        <h2 className="text-sm font-semibold">Conteúdo do pacote</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm leading-6">
          {CONTEUDO_EXPORTACAO.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
      <Alert variant="aviso" titulo="O pacote contém dados pessoais e documentos privados">
        Guarde-o em local protegido, com acesso restrito, e não o envie por canais abertos. Exportações acima de 200 MB
        são recusadas: nesse caso, solicite a exportação assistida à administração da plataforma.
      </Alert>
      <BaixarArquivo
        href={URL_EXPORTACAO}
        nome={nome}
        aceitar="application/zip"
        variante="primary"
        rotulo="Baixar exportação (ZIP)"
      />
    </div>
  );
}
