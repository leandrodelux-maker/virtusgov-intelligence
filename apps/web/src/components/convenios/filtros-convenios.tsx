"use client";

import { Building2, Funnel, FunnelX, MapPin, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Campo } from "@/components/ui/text-field";
import { MAX_CARACTERES_CNPJ } from "@/lib/cnpj";
import type { VisaoGeral } from "@/lib/consultas";
import {
  CAMPOS_FILTRO_CONVENIOS,
  descreverFiltroConvenio,
  LIMITE_PADRAO_CONVENIOS,
  LIMITES_CONVENIOS,
  ROTULOS_FILTRO_CONVENIOS,
  temFiltrosConvenios,
  validarFiltrosConvenios,
  type BrutosConvenios,
  type CampoFiltroConvenio,
  type ErrosConvenios,
  type FiltrosConvenios,
} from "@/lib/convenios";
import { formatarCnpj } from "@/lib/formatacao";

function brutosDe(filtros: FiltrosConvenios): BrutosConvenios {
  return {
    municipio_ibge: filtros.municipio_ibge ?? "",
    cnpj: filtros.cnpj ? formatarCnpj(filtros.cnpj) : "",
    situacao: filtros.situacao ?? "",
    vigentes: filtros.vigentes ? "1" : "",
    limit: String(filtros.limit ?? LIMITE_PADRAO_CONVENIOS),
  };
}

type Organizacao = VisaoGeral["organizacao"];

/**
 * Filtros de convênios. O estado digitado é local; "Aplicar" valida (mesmas regras da API) e
 * grava na URL. Atalhos aplicam o município ou o CNPJ da organização ativa (GET /visao-geral).
 */
export function FormularioFiltrosConvenios({
  filtros,
  organizacao,
  aoAplicar,
}: {
  filtros: FiltrosConvenios;
  organizacao: Organizacao | undefined;
  aoAplicar: (filtros: FiltrosConvenios) => void;
}) {
  const [valores, setValores] = useState<BrutosConvenios>(() => brutosDe(filtros));
  const [erros, setErros] = useState<ErrosConvenios>({});
  const formulario = useRef<HTMLFormElement>(null);

  function alterar(campo: CampoFiltroConvenio, valor: string) {
    setValores((atuais) => ({ ...atuais, [campo]: valor }));
    if (erros[campo]) setErros((atuais) => ({ ...atuais, [campo]: undefined }));
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarFiltrosConvenios(valores);
    setErros(resultado.erros);
    const primeiro = CAMPOS_FILTRO_CONVENIOS.find((campo) => resultado.erros[campo]);
    if (primeiro) {
      formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus();
      return;
    }
    aoAplicar(resultado.filtros);
  }

  function remover(campo: CampoFiltroConvenio) {
    const restantes = { ...filtros };
    delete restantes[campo];
    aoAplicar(restantes);
  }

  const municipio = organizacao?.municipio ?? null;
  const cnpj = organizacao?.cnpj ?? null;
  const ativos = CAMPOS_FILTRO_CONVENIOS.filter(
    (campo) => campo !== "limit" && descreverFiltroConvenio(campo, filtros),
  );

  return (
    <section aria-labelledby="filtros-convenios-titulo" className="rounded-md border bg-surface">
      <h2 id="filtros-convenios-titulo" className="sr-only">
        Filtros
      </h2>
      <form
        ref={formulario}
        role="search"
        aria-label="Filtros de convênios"
        noValidate
        onSubmit={enviar}
        className="space-y-4 p-4 sm:p-5"
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Campo
            id="filtro-convenio-municipio"
            rotulo={ROTULOS_FILTRO_CONVENIOS.municipio_ibge}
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
          <Campo
            id="filtro-convenio-cnpj"
            rotulo={ROTULOS_FILTRO_CONVENIOS.cnpj}
            erro={erros.cnpj}
            descricao="Numérico ou alfanumérico (ex.: 12.ABC.345/01DE-35)."
          >
            {(controle) => (
              <Input
                {...controle}
                name="cnpj"
                value={valores.cnpj ?? ""}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={MAX_CARACTERES_CNPJ}
                placeholder="00.000.000/0000-00"
                onChange={(e) => alterar("cnpj", e.target.value.toUpperCase())}
              />
            )}
          </Campo>
          <Campo
            id="filtro-convenio-situacao"
            rotulo={ROTULOS_FILTRO_CONVENIOS.situacao}
            erro={erros.situacao}
            descricao="Igual ao texto informado pela fonte."
          >
            {(controle) => (
              <Input
                {...controle}
                name="situacao"
                value={valores.situacao ?? ""}
                autoComplete="off"
                maxLength={80}
                onChange={(e) => alterar("situacao", e.target.value)}
              />
            )}
          </Campo>
          <Campo id="filtro-convenio-limite" rotulo={ROTULOS_FILTRO_CONVENIOS.limit} erro={erros.limit}>
            {(controle) => (
              <Select
                {...controle}
                name="limit"
                value={valores.limit ?? String(LIMITE_PADRAO_CONVENIOS)}
                onChange={(e) => alterar("limit", e.target.value)}
              >
                {LIMITES_CONVENIOS.map((limite) => (
                  <option key={limite} value={limite}>
                    {limite} instrumentos
                  </option>
                ))}
              </Select>
            )}
          </Campo>
        </div>
        <div className="flex items-start gap-3">
          <input
            id="filtro-convenio-vigentes"
            type="checkbox"
            name="vigentes"
            checked={valores.vigentes === "1"}
            onChange={(e) => alterar("vigentes", e.target.checked ? "1" : "")}
            aria-describedby="filtro-convenio-vigentes-ajuda"
            className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
          />
          <div className="space-y-1">
            <label htmlFor="filtro-convenio-vigentes" className="text-sm font-medium leading-none">
              {ROTULOS_FILTRO_CONVENIOS.vigentes}
            </label>
            <p id="filtro-convenio-vigentes-ajuda" className="text-xs text-muted-foreground">
              Fim da vigência a partir de hoje (horário de Brasília) e sem data de conclusão.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">
            <Funnel aria-hidden="true" />
            Aplicar filtros
          </Button>
          {temFiltrosConvenios(filtros) ? (
            <Button variant="secondary" onClick={() => aoAplicar({ limit: filtros.limit })}>
              <FunnelX aria-hidden="true" />
              Limpar filtros
            </Button>
          ) : null}
        </div>
        {municipio || cnpj ? (
          <div className="flex flex-wrap items-center gap-2 border-t pt-4">
            <p className="text-xs font-medium text-muted-foreground">Atalhos da organização:</p>
            {municipio ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-auto min-h-9 whitespace-normal py-1.5 text-left"
                aria-pressed={filtros.municipio_ibge === municipio.codigo_ibge}
                onClick={() => aoAplicar({ ...filtros, municipio_ibge: municipio.codigo_ibge })}
              >
                <MapPin aria-hidden="true" />
                Município: {municipio.nome} — {municipio.uf}
              </Button>
            ) : null}
            {cnpj ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-auto min-h-9 whitespace-normal py-1.5 text-left"
                aria-pressed={filtros.cnpj === cnpj}
                onClick={() => aoAplicar({ ...filtros, cnpj })}
              >
                <Building2 aria-hidden="true" />
                CNPJ: {formatarCnpj(cnpj)}
              </Button>
            ) : null}
          </div>
        ) : null}
      </form>

      {ativos.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3 sm:px-5">
          <p className="text-xs font-medium text-muted-foreground">Filtros aplicados:</p>
          <ul className="flex flex-wrap gap-2">
            {ativos.map((campo) => {
              const descricao = descreverFiltroConvenio(campo, filtros) ?? campo;
              return (
                <li key={campo}>
                  <span className="inline-flex max-w-full items-center gap-1 rounded-sm border bg-surface-muted py-0.5 pl-2 pr-0.5 text-xs">
                    <span className="min-w-0 break-words">{descricao}</span>
                    <button
                      type="button"
                      onClick={() => remover(campo)}
                      className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-background hover:text-foreground"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                      <span className="sr-only">Remover filtro {descricao}</span>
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
