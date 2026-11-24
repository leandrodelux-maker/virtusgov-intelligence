"use client";

import { Activity, BellRing, Building2, History } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { EstadoVazio } from "@/components/dados/estados";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { useSessaoAtiva } from "@/components/shell/contexto";
import { ListaAbas, PainelAba, type Aba } from "@/components/ui/abas";
import { LIMITE_PADRAO_EVENTOS, useTiposAlerta, type FiltrosEventos } from "@/lib/alertas";
import { tipoEventoValido } from "@/lib/assinaturas-alertas";
import { useIntegracoes, useVisaoGeral } from "@/lib/consultas";

import { AbaAssinaturas } from "./aba-assinaturas";
import { AbaEntregas } from "./aba-entregas";
import { AbaEventos } from "./aba-eventos";

const ABAS = ["eventos", "assinaturas", "entregas"] as const;
type IdAba = (typeof ABAS)[number];
const LISTA_ABAS: readonly Aba<IdAba>[] = [
  { id: "eventos", rotulo: "Eventos recentes", icone: Activity },
  { id: "assinaturas", rotulo: "Minhas assinaturas", icone: BellRing },
  { id: "entregas", rotulo: "Registro de entregas", icone: History },
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function lerUrl(params: URLSearchParams): { aba: IdAba; eventos: FiltrosEventos; assinatura: string | null } {
  const aba = ABAS.find((a) => a === params.get("aba")) ?? "eventos";
  const tipo = params.get("tipo") ?? "";
  const municipio = params.get("municipio_ibge") ?? "";
  const limite = Number.parseInt(params.get("limite") ?? "", 10);
  const assinatura = params.get("assinatura");
  return {
    aba,
    eventos: {
      tipo: tipoEventoValido(tipo) ? tipo : undefined,
      municipio_ibge: /^\d{7}$/.test(municipio) ? municipio : undefined,
      limite: limite >= 1 && limite <= 100 && limite !== LIMITE_PADRAO_EVENTOS ? limite : undefined,
    },
    assinatura: assinatura && UUID.test(assinatura) ? assinatura : null,
  };
}

/**
 * Alertas (opt-in): eventos recentes verificáveis, preferências de assinatura e registro de
 * entregas, em abas acessíveis com a aba e os filtros na URL.
 */
export function CentralAlertas() {
  const sessao = useSessaoAtiva();
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const chaveUrl = params.toString();
  const estado = useMemo(() => lerUrl(new URLSearchParams(chaveUrl)), [chaveUrl]);
  const tipos = useTiposAlerta();
  const integracoes = useIntegracoes();
  const visao = useVisaoGeral();
  const temOrganizacao = Boolean(sessao.organizacao_ativa);

  function navegar(alterar: (p: URLSearchParams) => void) {
    const novo = new URLSearchParams(chaveUrl);
    alterar(novo);
    const texto = novo.toString();
    router.replace(texto ? `${caminho}?${texto}` : caminho, { scroll: false });
  }

  function selecionarAba(aba: IdAba) {
    navegar((p) => {
      if (aba === "eventos") p.delete("aba");
      else p.set("aba", aba);
    });
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Gestão"
        titulo="Alertas"
        descricao={
          <>
            Mudanças detectadas em dados oficiais (documentos de emendas, sanções, convênios e
            contratações do PNCP), com a verificação de cada evento. Só recebe avisos quem assina, no
            canal, na frequência e no fuso escolhidos.
          </>
        }
      />

      {!temOrganizacao ? (
        <EstadoVazio icone={Building2} titulo="Selecione uma organização">
          <p>Os alertas são vinculados a uma organização. Escolha a organização ativa no cabeçalho.</p>
        </EstadoVazio>
      ) : (
        <div>
          <ListaAbas
            idBase="alertas"
            rotulo="Seções de alertas"
            abas={LISTA_ABAS}
            ativa={estado.aba}
            aoSelecionar={selecionarAba}
          />
          <PainelAba idBase="alertas" id="eventos" ativa={estado.aba === "eventos"}>
            <AbaEventos
              filtros={estado.eventos}
              tipos={tipos.data}
              fontes={integracoes.data}
              aoFiltrar={(f) =>
                navegar((p) => {
                  for (const [chave, valor] of [
                    ["tipo", f.tipo],
                    ["municipio_ibge", f.municipio_ibge],
                    ["limite", f.limite ? String(f.limite) : undefined],
                  ] as const) {
                    if (valor) p.set(chave, valor);
                    else p.delete(chave);
                  }
                })
              }
            />
          </PainelAba>
          <PainelAba idBase="alertas" id="assinaturas" ativa={estado.aba === "assinaturas"}>
            <AbaAssinaturas
              tipos={tipos.data}
              fontes={integracoes.data}
              municipioOrganizacao={visao.data?.organizacao?.municipio ?? null}
              aoVerEntregas={(id) =>
                navegar((p) => {
                  p.set("aba", "entregas");
                  p.set("assinatura", id);
                })
              }
            />
          </PainelAba>
          <PainelAba idBase="alertas" id="entregas" ativa={estado.aba === "entregas"}>
            <AbaEntregas
              assinaturaId={estado.assinatura}
              aoFiltrar={(id) =>
                navegar((p) => {
                  if (id) p.set("assinatura", id);
                  else p.delete("assinatura");
                })
              }
            />
          </PainelAba>
        </div>
      )}
    </div>
  );
}
