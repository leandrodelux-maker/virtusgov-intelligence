"use client";

import { FunnelX, MapPin, Search, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Campo } from "@/components/ui/text-field";
import type { VisaoGeral } from "@/lib/consultas";
import {
  CAMPOS_PRECOS,
  descreverFiltroPreco,
  ROTULOS_PRECOS,
  validarFiltrosPrecos,
  type BrutosPrecos,
  type CampoPreco,
  type ErrosPrecos,
  type FiltrosPrecos,
} from "@/lib/filtros-compras";
import { UFS } from "@/lib/territorio";

function brutosDe(filtros: FiltrosPrecos): BrutosPrecos {
  return {
    termo: filtros.termo ?? "",
    unidade: filtros.unidade ?? "",
    uf: filtros.uf ?? "",
    municipio_ibge: filtros.municipio_ibge ?? "",
    desde: filtros.desde ?? "",
    ate: filtros.ate ?? "",
    modalidade: filtros.modalidade ? String(filtros.modalidade) : "",
  };
}

type Organizacao = VisaoGeral["organizacao"];

/**
 * Filtros da pesquisa de preços. O estado digitado é local; "Pesquisar" valida (mesmas regras
 * da API) e grava na URL — o resultado e a exportação CSV usam exatamente esses filtros.
 */
export function FormularioPesquisaPrecos({
  filtros,
  organizacao,
  aoAplicar,
}: {
  filtros: FiltrosPrecos;
  organizacao: Organizacao | undefined;
  aoAplicar: (filtros: FiltrosPrecos) => void;
}) {
  const [valores, setValores] = useState<BrutosPrecos>(() => brutosDe(filtros));
  const [erros, setErros] = useState<ErrosPrecos>({});
  const formulario = useRef<HTMLFormElement>(null);

  function alterar(campo: CampoPreco, valor: string) {
    setValores((atuais) => ({ ...atuais, [campo]: valor }));
    if (erros[campo]) setErros((atuais) => ({ ...atuais, [campo]: undefined }));
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarFiltrosPrecos(valores);
    setErros(resultado.erros);
    const primeiro = CAMPOS_PRECOS.find((campo) => resultado.erros[campo]);
    if (primeiro) {
      formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus();
      return;
    }
    aoAplicar(resultado.filtros);
  }

  function remover(campo: CampoPreco) {
    const restantes = { ...filtros };
    delete restantes[campo];
    aoAplicar(restantes);
  }

  const municipio = organizacao?.municipio ?? null;
  const ativos = CAMPOS_PRECOS.filter(
    (campo) => campo !== "termo" && descreverFiltroPreco(campo, filtros),
  );

  return (
    <section aria-labelledby="filtros-precos-titulo" className="rounded-md border bg-surface">
      <h2 id="filtros-precos-titulo" className="sr-only">
        Parâmetros da pesquisa
      </h2>
      <form
        ref={formulario}
        role="search"
        aria-label="Pesquisa de preços"
        noValidate
        onSubmit={enviar}
        className="space-y-4 p-4 sm:p-5"
      >
        <Campo
          id="precos-termo"
          rotulo={ROTULOS_PRECOS.termo}
          erro={erros.termo}
          descricao="Todos os termos precisam aparecer na descrição do item (sem diferenciar acentos e maiúsculas)."
        >
          {(controle) => (
            <Input
              {...controle}
              name="termo"
              value={valores.termo ?? ""}
              autoComplete="off"
              maxLength={120}
              placeholder="Ex.: papel sulfite A4"
              onChange={(e) => alterar("termo", e.target.value)}
            />
          )}
        </Campo>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Campo
            id="precos-unidade"
            rotulo={ROTULOS_PRECOS.unidade}
            erro={erros.unidade}
            descricao="Opcional. A API normaliza a unidade (ex.: “un”, “und” e “unidade” formam o mesmo grupo)."
          >
            {(controle) => (
              <Input
                {...controle}
                name="unidade"
                value={valores.unidade ?? ""}
                autoComplete="off"
                maxLength={30}
                onChange={(e) => alterar("unidade", e.target.value)}
              />
            )}
          </Campo>
          <Campo id="precos-uf" rotulo={ROTULOS_PRECOS.uf} erro={erros.uf}>
            {(controle) => (
              <Select
                {...controle}
                name="uf"
                value={valores.uf ?? ""}
                onChange={(e) => alterar("uf", e.target.value)}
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
          <Campo
            id="precos-municipio"
            rotulo={ROTULOS_PRECOS.municipio_ibge}
            erro={erros.municipio_ibge}
          >
            {(controle) => (
              <Input
                {...controle}
                name="municipio_ibge"
                value={valores.municipio_ibge ?? ""}
                inputMode="numeric"
                autoComplete="off"
                maxLength={7}
                placeholder="7 dígitos"
                onChange={(e) => alterar("municipio_ibge", e.target.value)}
              />
            )}
          </Campo>
          <Campo id="precos-desde" rotulo={ROTULOS_PRECOS.desde} erro={erros.desde}>
            {(controle) => (
              <Input
                {...controle}
                type="date"
                name="desde"
                value={valores.desde ?? ""}
                onChange={(e) => alterar("desde", e.target.value)}
              />
            )}
          </Campo>
          <Campo id="precos-ate" rotulo={ROTULOS_PRECOS.ate} erro={erros.ate}>
            {(controle) => (
              <Input
                {...controle}
                type="date"
                name="ate"
                value={valores.ate ?? ""}
                onChange={(e) => alterar("ate", e.target.value)}
              />
            )}
          </Campo>
          <Campo
            id="precos-modalidade"
            rotulo={ROTULOS_PRECOS.modalidade}
            erro={erros.modalidade}
            descricao="Opcional. Código numérico da tabela de modalidades do PNCP."
          >
            {(controle) => (
              <Input
                {...controle}
                name="modalidade"
                value={valores.modalidade ?? ""}
                inputMode="numeric"
                autoComplete="off"
                maxLength={3}
                onChange={(e) => alterar("modalidade", e.target.value)}
              />
            )}
          </Campo>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">
            <Search aria-hidden="true" />
            Pesquisar preços
          </Button>
          {ativos.length > 0 ? (
            <Button
              variant="secondary"
              onClick={() => aoAplicar(filtros.termo ? { termo: filtros.termo } : {})}
            >
              <FunnelX aria-hidden="true" />
              Limpar recortes
            </Button>
          ) : null}
          {municipio ? (
            <Button
              variant="secondary"
              size="sm"
              className="h-auto min-h-9 max-w-full shrink whitespace-normal py-1.5 text-left aria-pressed:border-primary aria-pressed:bg-primary/10"
              aria-pressed={filtros.municipio_ibge === municipio.codigo_ibge}
              onClick={() => {
                const resultado = validarFiltrosPrecos({
                  ...valores,
                  municipio_ibge: municipio.codigo_ibge,
                });
                alterar("municipio_ibge", municipio.codigo_ibge);
                if (resultado.filtros.termo) aoAplicar(resultado.filtros);
              }}
            >
              <MapPin aria-hidden="true" />
              Usar município da organização: {municipio.nome} — {municipio.uf}
            </Button>
          ) : null}
        </div>
      </form>

      {ativos.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3 sm:px-5">
          <p className="text-xs font-medium text-muted-foreground">Recortes aplicados:</p>
          <ul className="flex flex-wrap gap-2">
            {ativos.map((campo) => {
              const descricao = descreverFiltroPreco(campo, filtros) ?? campo;
              return (
                <li key={campo}>
                  <span className="inline-flex max-w-full items-center gap-1 rounded-sm border bg-surface-muted py-0.5 pl-2 pr-0.5 text-xs">
                    <span className="min-w-0 break-words">{descricao}</span>
                    <button
                      type="button"
                      onClick={() => remover(campo)}
                      className="inline-flex size-7 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-background hover:text-foreground"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                      <span className="sr-only">Remover recorte {descricao}</span>
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
