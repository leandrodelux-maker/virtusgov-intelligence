"use client";

import { Command } from "cmdk";
import { LoaderCircle, MapPin, Moon, Search, Sun, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Dialogo, FOCO_INICIAL } from "@/components/ui/dialogo";
import { problemaDe } from "@/lib/api";
import { useMunicipios } from "@/lib/consultas";
import { comAno } from "@/lib/exercicio";
import { normalizarTexto } from "@/lib/formatacao";
import { paginasBuscaVisiveis } from "@/lib/navegacao";
import { useAdiado } from "@/lib/use-adiado";
import { useTema } from "@/lib/tema";
import { cn } from "@/lib/utils";

const classeItem =
  "flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm text-foreground data-[selected=true]:bg-primary/10 data-[selected=true]:shadow-[inset_3px_0_0_var(--primary)] [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground data-[selected=true]:[&_svg]:text-primary";
const classeGrupo =
  "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground";

export const ATALHO_PALETA = "Control+K Meta+K";

/**
 * Paleta de comandos (Ctrl/Cmd+K): navega entre as páginas disponíveis e busca municípios por
 * nome na base do IBGE (GET /api/v1/municipios?busca=). Teclado: ↑/↓, Enter, Esc.
 */
export function PaletaComandos({
  aberta,
  aoFechar,
  ano,
  adminPlataforma,
}: {
  aberta: boolean;
  aoFechar: () => void;
  ano: number | null;
  /** Páginas exclusivas da plataforma só aparecem para o administrador global. */
  adminPlataforma: boolean;
}) {
  return (
    <Dialogo
      aberto={aberta}
      aoFechar={aoFechar}
      titulo="Busca global"
      descricao="Navegue entre as páginas ou busque um município pelo nome."
      semCabecalho
      className="max-w-xl"
    >
      <ConteudoPaleta aoFechar={aoFechar} ano={ano} adminPlataforma={adminPlataforma} />
    </Dialogo>
  );
}

function ConteudoPaleta({
  aoFechar,
  ano,
  adminPlataforma,
}: {
  aoFechar: () => void;
  ano: number | null;
  adminPlataforma: boolean;
}) {
  const router = useRouter();
  const { escuro, definir } = useTema();
  const [termo, setTermo] = useState("");
  const termoAdiado = useAdiado(termo.trim(), 250);
  const buscaMunicipios = termoAdiado.length >= 2;
  const municipios = useMunicipios(termoAdiado, "", { limite: 8, habilitada: buscaMunicipios });

  const normalizado = normalizarTexto(termo);
  const paginas = paginasBuscaVisiveis(adminPlataforma).filter((pagina) =>
    [pagina.rotulo, pagina.descricao ?? "", ...(pagina.termos ?? [])].some((texto) =>
      normalizarTexto(texto).includes(normalizado),
    ),
  );

  function ir(href: string) {
    aoFechar();
    router.push(href);
  }

  const carregandoMunicipios =
    buscaMunicipios && (municipios.isFetching || termoAdiado !== termo.trim());
  const listaMunicipios = buscaMunicipios && !municipios.isError ? (municipios.data ?? []) : [];

  return (
    <Command label="Busca global" shouldFilter={false} loop vimBindings={false}>
      <div className="flex items-center gap-2 border-b px-4 focus-within:shadow-[inset_0_-2px_0_var(--focus-ring)]">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <Command.Input
          value={termo}
          onValueChange={setTermo}
          {...FOCO_INICIAL}
          placeholder="Buscar páginas e municípios…"
          className="h-12 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground md:text-sm"
        />
        <kbd className="hidden rounded-sm border px-1.5 py-0.5 text-[0.6875rem] text-muted-foreground sm:inline">
          Esc
        </kbd>
        {/* sem tecla Esc no celular: botão explícito (o diálogo devolve o foco a quem o abriu) */}
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar busca"
          className="-mr-2 inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <Command.List className="max-h-[min(24rem,55dvh)] overflow-y-auto p-2">
        <Command.Empty className="px-3 py-6 text-center text-sm text-muted-foreground">
          {carregandoMunicipios ? "Buscando…" : "Nenhum resultado encontrado."}
        </Command.Empty>

        {paginas.length > 0 ? (
          <Command.Group heading="Páginas" className={classeGrupo}>
            {paginas.map((pagina) => {
              const Icone = pagina.icone;
              return (
                <Command.Item
                  key={pagina.href}
                  value={`pagina:${pagina.href}`}
                  onSelect={() => ir(comAno(pagina.href, ano))}
                  className={classeItem}
                >
                  <Icone aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{pagina.rotulo}</span>
                    {pagina.descricao ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {pagina.descricao}
                      </span>
                    ) : null}
                  </span>
                </Command.Item>
              );
            })}
          </Command.Group>
        ) : null}

        {buscaMunicipios ? (
          <Command.Group heading="Municípios (IBGE)" className={classeGrupo}>
            {carregandoMunicipios && listaMunicipios.length === 0 ? (
              <Command.Loading label="Buscando municípios">
                <span className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  Buscando municípios…
                </span>
              </Command.Loading>
            ) : null}
            {municipios.isError ? (
              <p role="alert" className="px-3 py-2 text-sm text-danger">
                {problemaDe(municipios.error).detalhe}
              </p>
            ) : null}
            {listaMunicipios.map((municipio) => (
              <Command.Item
                key={municipio.codigo_ibge}
                value={`municipio:${municipio.codigo_ibge}`}
                onSelect={() => ir(`/municipios/${municipio.codigo_ibge}`)}
                className={classeItem}
              >
                <MapPin aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">
                  {municipio.nome} <span className="text-muted-foreground">— {municipio.uf}</span>
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  IBGE {municipio.codigo_ibge}
                </span>
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}

        {normalizarTexto("tema escuro claro aparência").includes(normalizado) || !normalizado ? (
          <Command.Group heading="Preferências" className={classeGrupo}>
            <Command.Item
              value="acao:tema"
              onSelect={() => {
                definir(escuro ? "claro" : "escuro");
                aoFechar();
              }}
              className={classeItem}
            >
              {escuro ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
              {escuro ? "Usar tema claro" : "Usar tema escuro"}
            </Command.Item>
          </Command.Group>
        ) : null}
      </Command.List>
      <p
        className={cn(
          "flex flex-wrap gap-x-4 gap-y-1 border-t px-4 py-2 text-xs text-muted-foreground",
          // no celular, sem a dica de municípios, a barra ficaria vazia
          buscaMunicipios && "hidden sm:flex",
        )}
      >
        {/* atalhos de teclado físico só em telas largas; no toque eles não se aplicam */}
        <span className="hidden sm:inline">↑ ↓ para navegar</span>
        <span className="hidden sm:inline">Enter para abrir</span>
        <span className="hidden sm:inline">Esc para fechar</span>
        {!buscaMunicipios ? <span>Digite 2 letras para buscar municípios</span> : null}
      </p>
    </Command>
  );
}
