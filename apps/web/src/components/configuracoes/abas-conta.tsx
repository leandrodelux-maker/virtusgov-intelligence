"use client";

import { Archive, CircleCheck, CircleDashed, Lock, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";

import { AlertaProblema } from "@/components/auth/estados";
import { BaixarArquivo } from "@/components/dados/baixar-arquivo";
import { CarregandoBloco, CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { HashVerificavel } from "@/components/dados/hash";
import { podeAdministrarOrganizacao, useSessaoAtiva } from "@/components/shell/contexto";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { descreverEspera, ErroApi, problemaDe } from "@/lib/api";
import {
  INTERVALO_EXPORTACOES_MS,
  URL_EXPORTACAO,
  urlArquivoExportacao,
  useAssinatura,
  useExportacoes,
  useFaturas,
  useImplantacao,
  useSolicitarExportacao,
  type Exportacao,
  type Fatura,
} from "@/lib/conta";
import {
  formatarBytes,
  formatarData,
  formatarInstante,
  formatarMesAno,
  formatarMoeda,
  hojeEmBrasilia,
} from "@/lib/formatacao";
import {
  descreverStatusExportacao,
  descreverStatusFatura,
  exportacaoDisponivel,
  exportacaoEmAndamento,
} from "@/lib/regras-saas";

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
  const [grande, setGrande] = useState(false);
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
        Guarde-o em local protegido, com acesso restrito, e não o envie por canais abertos. O download imediato vai
        até 200 MB; acima disso, use a exportação em segundo plano (o pacote fica disponível por 7 dias).
      </Alert>
      <BaixarArquivo
        href={URL_EXPORTACAO}
        nome={nome}
        aceitar="application/zip"
        variante="primary"
        rotulo="Baixar exportação (ZIP)"
        aoFalhar={(problema) => setGrande(problema.codigo === "exportacao_grande")}
        ocultarProblema={(problema) => problema.codigo === "exportacao_grande"}
      />
      <ExportacoesEmSegundoPlano grande={grande} />
    </div>
  );
}

function ExportacoesEmSegundoPlano({ grande }: { grande: boolean }) {
  const exportacoes = useExportacoes();
  const solicitar = useSolicitarExportacao();
  const agora = exportacoes.dataUpdatedAt;
  const problema = solicitar.isError ? problemaDe(solicitar.error) : null;

  const botao = (
    <Button
      variant={grande ? "primary" : "secondary"}
      carregando={solicitar.isPending}
      onClick={() => {
        if (!solicitar.isPending) solicitar.mutate();
      }}
    >
      {solicitar.isPending ? null : <Archive aria-hidden="true" />}
      {solicitar.isPending ? "Solicitando…" : "Solicitar exportação em segundo plano"}
    </Button>
  );

  let lista: ReactNode;
  if (exportacoes.isPending) {
    lista = <CarregandoBloco rotulo="Carregando as exportações…" />;
  } else if (exportacoes.isError && !exportacoes.data) {
    lista = (
      <EstadoErro erro={exportacoes.error} aoTentarNovamente={() => exportacoes.refetch()} tentando={exportacoes.isFetching} />
    );
  } else if (exportacoes.data.length === 0) {
    lista = (
      <EstadoVazio icone={Archive} titulo="Nenhuma exportação em segundo plano">
        <p>As exportações solicitadas aparecem aqui com a situação, o tamanho, o SHA-256 e a validade.</p>
      </EstadoVazio>
    );
  } else {
    lista = (
      <ul aria-label="Exportações recentes" className="divide-y rounded-md border bg-surface">
        {exportacoes.data.map((e) => (
          <ItemExportacao key={e.id} exportacao={e} agora={agora} />
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby="exportacoes-titulo" className="space-y-3 border-t pt-5">
      <div className="space-y-1">
        <h2 id="exportacoes-titulo" className="text-base font-semibold">
          Exportação em segundo plano
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Sem o limite de 200 MB: o pacote é gerado no servidor e fica disponível para baixar por 7 dias. Até 3
          solicitações por dia; uma de cada vez.
        </p>
      </div>
      {grande ? (
        <Alert variant="aviso" titulo="A exportação passou de 200 MB">
          O download imediato foi recusado pelo tamanho. Solicite a exportação em segundo plano: acompanhe a situação
          abaixo e baixe o pacote quando estiver pronto.
        </Alert>
      ) : null}
      {solicitar.isSuccess ? (
        <Alert variant="sucesso" titulo="Exportação solicitada">
          O pacote está sendo gerado. Esta lista é atualizada automaticamente enquanto houver exportação em andamento.
        </Alert>
      ) : null}
      {problema?.codigo === "exportacao_em_andamento" ? (
        <Alert variant="aviso" titulo="Já há uma exportação em andamento">
          Aguarde a conclusão da exportação atual, acompanhando a lista abaixo.
        </Alert>
      ) : problema?.status === 429 ? (
        <Alert variant="aviso" role="alert" titulo="Limite de exportações atingido">
          São permitidas até 3 exportações em segundo plano por dia
          {problema.aguardarSegundos ? `; tente novamente em ${descreverEspera(problema.aguardarSegundos)}` : ""}.
        </Alert>
      ) : (
        <AlertaProblema problema={problema} />
      )}
      <div>{botao}</div>
      {lista}
      {exportacoes.data ? (
        <NotaFonte
          fonte="exportações da organização no VirtusGov"
          atualizadoEm={new Date(exportacoes.dataUpdatedAt).toISOString()}
          rotuloAtualizacao="Consultado em"
          cobertura={
            exportacaoEmAndamento(exportacoes.data)
              ? `atualização automática a cada ${INTERVALO_EXPORTACOES_MS / 1000} segundos enquanto houver exportação em andamento`
              : "últimas 20 solicitações"
          }
        />
      ) : null}
    </section>
  );
}

function ItemExportacao({ exportacao: e, agora }: { exportacao: Exportacao; agora: number }) {
  const disponivel = exportacaoDisponivel(e, agora);
  const dataArquivo = (e.concluida_em ?? e.solicitada_em).slice(0, 10).replaceAll("-", "");
  return (
    <li className="space-y-2 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-2">
          <SeloSituacao descricao={descreverStatusExportacao(e, agora)} />
          <span className="text-muted-foreground">
            Solicitada em <time dateTime={e.solicitada_em}>{formatarInstante(e.solicitada_em)}</time>
          </span>
        </span>
        {disponivel ? (
          <BaixarArquivo
            href={urlArquivoExportacao(e.id)}
            nome={`virtusgov-exportacao-${dataArquivo}.zip`}
            aceitar="application/zip"
            tamanho="sm"
            rotulo="Baixar"
            rotuloAcessivel={`Baixar a exportação solicitada em ${formatarInstante(e.solicitada_em)}`}
          />
        ) : null}
      </div>
      <dl className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
        <div className="flex flex-wrap gap-1">
          <dt className="text-muted-foreground">Concluída em:</dt>
          <dd>{e.concluida_em ? <time dateTime={e.concluida_em}>{formatarInstante(e.concluida_em)}</time> : "—"}</dd>
        </div>
        <div className="flex flex-wrap gap-1">
          <dt className="text-muted-foreground">Tamanho:</dt>
          <dd>{e.tamanho_bytes != null ? formatarBytes(e.tamanho_bytes) : "—"}</dd>
        </div>
        <div className="flex flex-wrap gap-1">
          <dt className="text-muted-foreground">Válida até:</dt>
          <dd>{e.expira_em ? <time dateTime={e.expira_em}>{formatarInstante(e.expira_em)}</time> : "—"}</dd>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          <dt className="text-muted-foreground">SHA-256:</dt>
          <dd className="min-w-0">
            {e.sha256 ? <HashVerificavel hash={e.sha256} descricao="do pacote exportado" /> : "—"}
          </dd>
        </div>
      </dl>
      {e.status === "falha" && e.erro ? <p className="text-xs text-danger">{e.erro}</p> : null}
    </li>
  );
}
