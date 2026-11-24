"use client";

import { Building2, ExternalLink, FileArchive, Gauge, Globe, ListChecks, Palette, ReceiptText, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { EstadoVazio } from "@/components/dados/estados";
import { CabecalhoPagina } from "@/components/shell/cabecalho-pagina";
import { podeAdministrarOrganizacao, useSessaoAtiva } from "@/components/shell/contexto";
import { ListaAbas, PainelAba, type Aba } from "@/components/ui/abas";
import { buttonVariants } from "@/components/ui/button";
import { urlPortal } from "@/lib/conta";

import { AbaEncerramento } from "./aba-encerramento";
import { AbaMarca } from "./aba-marca";
import { AbaAssinatura, AbaExportacao, AbaFaturas, AbaImplantacao } from "./abas-conta";

type IdAba = "assinatura" | "faturas" | "marca" | "implantacao" | "exportacao" | "encerramento";

const TODAS: readonly (Aba<IdAba> & { somenteAdmin?: boolean })[] = [
  { id: "assinatura", rotulo: "Assinatura e uso", icone: Gauge },
  { id: "faturas", rotulo: "Faturas", icone: ReceiptText, somenteAdmin: true },
  { id: "marca", rotulo: "Marca", icone: Palette },
  { id: "implantacao", rotulo: "Implantação", icone: ListChecks },
  { id: "exportacao", rotulo: "Exportação", icone: FileArchive, somenteAdmin: true },
  { id: "encerramento", rotulo: "Encerramento", icone: TriangleAlert, somenteAdmin: true },
];

/**
 * Configurações da organização (etapa 14): assinatura e uso, faturas (BRL), marca, implantação,
 * exportação e encerramento. Faturas, exportação e encerramento só aparecem para quem tem
 * `organizacao.administrar` (o servidor também recusa os demais). A aba fica na URL (?aba=).
 */
export function ConfiguracoesOrganizacao() {
  const sessao = useSessaoAtiva();
  const admin = podeAdministrarOrganizacao(sessao);
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  const abas = TODAS.filter((a) => admin || !a.somenteAdmin);
  const aba = abas.find((a) => a.id === params.get("aba"))?.id ?? "assinatura";
  const organizacao = sessao.organizacoes.find((o) => o.id === sessao.organizacao_ativa);

  function selecionarAba(nova: IdAba) {
    router.replace(nova === "assinatura" ? caminho : `${caminho}?aba=${nova}`, { scroll: false });
  }

  return (
    <div className="space-y-6">
      <CabecalhoPagina
        secao="Plataforma"
        titulo="Configurações da organização"
        descricao={
          organizacao
            ? `${organizacao.nome}: plano e uso, cobrança, marca do portal público, implantação e dados da conta.`
            : "Plano e uso, cobrança, marca do portal público, implantação e dados da conta."
        }
        acoes={
          sessao.organizacao_ativa ? (
            <>
              <Link href="/configuracoes/publicacoes" className={buttonVariants({ variant: "secondary" })}>
                <Globe aria-hidden="true" />
                Publicações do portal
              </Link>
              {organizacao?.slug ? (
                <Link
                  href={urlPortal(organizacao.slug)}
                  target="_blank"
                  rel="noopener"
                  className={buttonVariants({ variant: "ghost" })}
                >
                  <ExternalLink aria-hidden="true" />
                  Ver portal público
                  <span className="sr-only">({urlPortal(organizacao.slug)}, abre em nova aba)</span>
                </Link>
              ) : null}
            </>
          ) : null
        }
      />
      {!sessao.organizacao_ativa ? (
        <EstadoVazio icone={Building2} titulo="Selecione uma organização">
          <p>As configurações são da organização ativa. Escolha a organização no cabeçalho.</p>
        </EstadoVazio>
      ) : (
        <div>
          <ListaAbas idBase="conta" rotulo="Seções das configurações" abas={abas} ativa={aba} aoSelecionar={selecionarAba} />
          <PainelAba idBase="conta" id="assinatura" ativa={aba === "assinatura"}>
            <AbaAssinatura />
          </PainelAba>
          {admin ? (
            <PainelAba idBase="conta" id="faturas" ativa={aba === "faturas"}>
              {aba === "faturas" ? <AbaFaturas /> : null}
            </PainelAba>
          ) : null}
          <PainelAba idBase="conta" id="marca" ativa={aba === "marca"}>
            {aba === "marca" ? <AbaMarca /> : null}
          </PainelAba>
          <PainelAba idBase="conta" id="implantacao" ativa={aba === "implantacao"}>
            {aba === "implantacao" ? <AbaImplantacao /> : null}
          </PainelAba>
          {admin ? (
            <>
              <PainelAba idBase="conta" id="exportacao" ativa={aba === "exportacao"}>
                <AbaExportacao />
              </PainelAba>
              <PainelAba idBase="conta" id="encerramento" ativa={aba === "encerramento"}>
                {aba === "encerramento" ? <AbaEncerramento aoIrExportacao={() => selecionarAba("exportacao")} /> : null}
              </PainelAba>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
