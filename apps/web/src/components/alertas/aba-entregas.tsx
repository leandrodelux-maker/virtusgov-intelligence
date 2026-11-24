"use client";

import { Inbox } from "lucide-react";

import { CarregandoTabela, EstadoErro, EstadoVazio } from "@/components/dados/estados";
import { NotaFonte } from "@/components/dados/fonte";
import { useSessaoAtiva, veEntregasDaOrganizacao } from "@/components/shell/contexto";
import { Select } from "@/components/ui/select";
import { criarColunas, TabelaDados, type ColunasTabela } from "@/components/ui/tabela-dados";
import { Campo } from "@/components/ui/text-field";
import { LIMITE_PADRAO_ENTREGAS, useAssinaturas, useEntregas, type EntregaAlerta } from "@/lib/alertas";
import { rotuloCanal, rotuloMotivoCancelamento, rotuloTipoEntrega } from "@/lib/assinaturas-alertas";
import { formatarInstante, formatarInteiro } from "@/lib/formatacao";

import { StatusEntrega } from "./rotulos";

const coluna = criarColunas<EntregaAlerta>();

function Instante({ valor, vazio }: { valor: string | null; vazio: string }) {
  return valor ? (
    <time dateTime={valor}>{formatarInstante(valor)}</time>
  ) : (
    <span className="text-muted-foreground">{vazio}</span>
  );
}

function colunas(nomeAssinatura: (id: string) => string): ColunasTabela<EntregaAlerta> {
  return [
    coluna.accessor("criada_em", {
      header: "Gerada em",
      meta: { cabecalhoDaLinha: true, classe: "whitespace-nowrap" },
      cell: (info) => <Instante valor={info.getValue()} vazio="—" />,
    }),
    coluna.accessor("assinatura_id", {
      header: "Assinatura",
      meta: { classe: "min-w-44" },
      cell: (info) => (
        <span className="block">
          {nomeAssinatura(info.getValue())}
          <span className="block text-xs text-muted-foreground">
            {rotuloTipoEntrega(info.row.original.tipo)} · {rotuloCanal(info.row.original.canal)}
          </span>
        </span>
      ),
    }),
    coluna.accessor("status", {
      header: "Status",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => <StatusEntrega status={info.getValue()} />,
    }),
    coluna.accessor("tentativas", {
      header: "Tentativas",
      meta: { numerico: true },
      cell: (info) => formatarInteiro(info.getValue()),
    }),
    coluna.accessor("eventos", {
      header: "Eventos",
      meta: { numerico: true },
      cell: (info) => formatarInteiro(info.getValue()),
    }),
    coluna.accessor("ultimo_erro", {
      header: "Último erro",
      meta: { classe: "min-w-48 max-w-xs" },
      cell: (info) => {
        const erro = info.getValue();
        return erro ? <span className="break-words text-sm">{erro}</span> : <span className="text-muted-foreground">Nenhum</span>;
      },
    }),
    coluna.accessor("motivo_cancelamento", {
      header: "Motivo do cancelamento",
      meta: { classe: "min-w-44" },
      cell: (info) => {
        const motivo = rotuloMotivoCancelamento(info.getValue());
        return motivo ? motivo : <span className="text-muted-foreground">—</span>;
      },
    }),
    coluna.accessor("proxima_tentativa_em", {
      header: "Próxima tentativa",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => <Instante valor={info.getValue()} vazio="—" />,
    }),
    coluna.accessor("enviada_em", {
      header: "Enviada em",
      meta: { classe: "whitespace-nowrap" },
      cell: (info) => <Instante valor={info.getValue()} vazio="Não enviada" />,
    }),
  ];
}

/**
 * Registro de entregas (GET /api/v1/alertas/entregas): status no outbox, tentativas, último erro
 * e motivo de cancelamento. Quem tem permissão de auditoria vê as entregas da organização.
 */
export function AbaEntregas({
  assinaturaId,
  aoFiltrar,
}: {
  assinaturaId: string | null;
  aoFiltrar: (assinaturaId: string | null) => void;
}) {
  const sessao = useSessaoAtiva();
  const organizacaoInteira = veEntregasDaOrganizacao(sessao);
  const assinaturas = useAssinaturas();
  const consulta = useEntregas(assinaturaId);
  const entregas = consulta.data ?? [];
  const nomeAssinatura = (id: string) =>
    assinaturas.data?.find((a) => a.id === id)?.nome ?? "Assinatura de outra pessoa da organização";

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {organizacaoInteira
          ? "Você vê as entregas de toda a organização (permissão de auditoria)."
          : "Você vê só as entregas das suas assinaturas."}{" "}
        Falhas temporárias são tentadas de novo com intervalo crescente; o histórico de uma
        assinatura é excluído junto com ela.
      </p>
      <Campo id="entregas-assinatura" rotulo="Assinatura" className="max-w-md">
        {(controle) => (
          <Select
            {...controle}
            value={assinaturaId ?? ""}
            onChange={(e) => aoFiltrar(e.target.value || null)}
          >
            <option value="">Todas as assinaturas</option>
            {(assinaturas.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </Select>
        )}
      </Campo>
      {consulta.isPending ? (
        <CarregandoTabela rotulo="Carregando entregas…" colunas={6} />
      ) : consulta.isError && !consulta.data ? (
        <EstadoErro erro={consulta.error} aoTentarNovamente={() => consulta.refetch()} tentando={consulta.isFetching} />
      ) : entregas.length === 0 ? (
        <EstadoVazio icone={Inbox} titulo="Nenhuma entrega registrada">
          <p>
            As entregas aparecem quando um evento no escopo de uma assinatura ativa é detectado (ou
            quando um resumo vence). Sem canal de envio configurado, elas ficam pendentes aqui.
          </p>
        </EstadoVazio>
      ) : (
        <TabelaDados
          colunas={colunas(nomeAssinatura)}
          dados={entregas}
          idDaLinha={(e) => e.id}
          legenda={`Registro de entregas, da mais recente para a mais antiga (até ${LIMITE_PADRAO_ENTREGAS}); horários de Brasília. ${formatarInteiro(entregas.length)} ${entregas.length === 1 ? "entrega exibida" : "entregas exibidas"}.`}
          rotuloRegiao="Tabela de entregas de alertas (role horizontalmente para ver todas as colunas)"
        />
      )}
      <NotaFonte
        fonte="registro de entregas (outbox) do VirtusGov"
        atualizadoEm={consulta.data ? (entregas[0]?.criada_em ?? null) : undefined}
        rotuloAtualizacao="Entrega mais recente gerada em"
        cobertura={organizacaoInteira ? "assinaturas da organização" : "suas assinaturas"}
      />
    </div>
  );
}
