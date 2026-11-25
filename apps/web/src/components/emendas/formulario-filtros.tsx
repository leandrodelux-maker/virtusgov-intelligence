"use client";

import { Funnel, FunnelX, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/text-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { MAX_CARACTERES_CNPJ } from "@/lib/cnpj";
import { opcoesDeExercicio } from "@/lib/exercicio";
import {
  CAMPOS_FILTRO,
  descreverFiltros,
  ROTULOS_FILTRO,
  temFiltros,
  validarFiltros,
  type CampoFiltro,
  type ErrosFiltro,
  type FiltrosEmendas,
  type ValoresBrutos,
} from "@/lib/filtros-emendas";
import { formatarCnpj } from "@/lib/formatacao";
import { UFS } from "@/lib/territorio";

function brutosDe(filtros: FiltrosEmendas): ValoresBrutos {
  return {
    ano: filtros.ano ? String(filtros.ano) : "",
    codigo: filtros.codigo ?? "",
    autor: filtros.autor ?? "",
    cnpj: filtros.cnpj ? formatarCnpj(filtros.cnpj) : "",
    uf: filtros.uf ?? "",
    municipio_ibge: filtros.municipio_ibge ?? "",
    acao: filtros.acao ?? "",
  };
}

/**
 * Filtros do radar. O estado digitado é local; "Aplicar" valida (mesmas regras da API) e grava
 * na URL. O componente é remontado (key) quando a URL muda por outro caminho.
 */
export function FormularioFiltros({
  filtros,
  aoAplicar,
}: {
  filtros: FiltrosEmendas;
  aoAplicar: (filtros: FiltrosEmendas) => void;
}) {
  const [valores, setValores] = useState<ValoresBrutos>(() => brutosDe(filtros));
  const [erros, setErros] = useState<ErrosFiltro>({});
  const formulario = useRef<HTMLFormElement>(null);
  const anos = opcoesDeExercicio();
  if (filtros.ano && !anos.includes(filtros.ano)) anos.unshift(filtros.ano);

  function alterar(campo: CampoFiltro, valor: string) {
    setValores((atuais) => ({ ...atuais, [campo]: valor }));
    if (erros[campo]) setErros((atuais) => ({ ...atuais, [campo]: undefined }));
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const resultado = validarFiltros(valores);
    setErros(resultado.erros);
    const primeiro = CAMPOS_FILTRO.find((campo) => resultado.erros[campo]);
    if (primeiro) {
      formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus();
      return;
    }
    aoAplicar(resultado.filtros);
  }

  function remover(campo: CampoFiltro) {
    const restantes = { ...filtros };
    delete restantes[campo];
    aoAplicar(restantes);
  }

  const ativos = descreverFiltros(filtros);

  return (
    <section aria-labelledby="filtros-titulo" className="cartao-superficie">
      <h2 id="filtros-titulo" className="sr-only">
        Filtros
      </h2>
      <form
        ref={formulario}
        role="search"
        aria-label="Filtros do radar de emendas"
        noValidate
        onSubmit={enviar}
        className="space-y-4 p-4 sm:p-5"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
          <Campo id="filtro-ano" rotulo={ROTULOS_FILTRO.ano} erro={erros.ano}>
            {(controle) => (
              <Select
                {...controle}
                name="ano"
                value={valores.ano ?? ""}
                onChange={(e) => alterar("ano", e.target.value)}
              >
                <option value="">Todos</option>
                {anos.map((ano) => (
                  <option key={ano} value={ano}>
                    {ano}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
          <Campo
            id="filtro-codigo"
            rotulo={ROTULOS_FILTRO.codigo}
            erro={erros.codigo}
            descricao="Completo (202571100002) ou autor e número (71100002)."
          >
            {(controle) => (
              <Input
                {...controle}
                name="codigo"
                value={valores.codigo ?? ""}
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                maxLength={24}
                placeholder="Ex.: 202571100002"
                onChange={(e) => alterar("codigo", e.target.value)}
              />
            )}
          </Campo>
          <Campo
            id="filtro-autor"
            rotulo={ROTULOS_FILTRO.autor}
            erro={erros.autor}
            descricao="Parte do nome do parlamentar ou da bancada."
          >
            {(controle) => (
              <Input
                {...controle}
                name="autor"
                value={valores.autor ?? ""}
                maxLength={120}
                autoComplete="off"
                onChange={(e) => alterar("autor", e.target.value)}
              />
            )}
          </Campo>
          <Campo
            id="filtro-cnpj"
            rotulo={ROTULOS_FILTRO.cnpj}
            erro={erros.cnpj}
            descricao="Numérico ou alfanumérico (ex.: 12.ABC.345/01DE-35). Mostra também os valores por fase dos documentos desse favorecido."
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
          <Campo id="filtro-uf" rotulo={ROTULOS_FILTRO.uf} erro={erros.uf}>
            {(controle) => (
              <Select
                {...controle}
                name="uf"
                value={valores.uf ?? ""}
                onChange={(e) => alterar("uf", e.target.value)}
              >
                <option value="">Todas</option>
                {UFS.map((uf) => (
                  <option key={uf.sigla} value={uf.sigla}>
                    {uf.sigla} — {uf.nome}
                  </option>
                ))}
              </Select>
            )}
          </Campo>
          <Campo
            id="filtro-municipio"
            rotulo={ROTULOS_FILTRO.municipio_ibge}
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
          <Campo id="filtro-acao" rotulo={ROTULOS_FILTRO.acao} erro={erros.acao}>
            {(controle) => (
              <Input
                {...controle}
                name="acao"
                value={valores.acao ?? ""}
                autoComplete="off"
                maxLength={4}
                placeholder="Ex.: 2E89"
                className="uppercase placeholder:normal-case"
                onChange={(e) => alterar("acao", e.target.value)}
              />
            )}
          </Campo>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit">
            <Funnel aria-hidden="true" />
            Aplicar filtros
          </Button>
          {temFiltros(filtros) ? (
            <Button variant="secondary" onClick={() => aoAplicar({})}>
              <FunnelX aria-hidden="true" />
              Limpar filtros
            </Button>
          ) : null}
        </div>
      </form>

      {ativos.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3 sm:px-5">
          <p className="text-xs font-medium text-muted-foreground">Filtros aplicados:</p>
          <ul className="flex flex-wrap gap-2">
            {CAMPOS_FILTRO.filter((campo) => filtros[campo] !== undefined).map((campo) => {
              const descricao = descreverFiltros({ [campo]: filtros[campo] })[0] ?? campo;
              return (
                <li key={campo}>
                  <span className="inline-flex items-center gap-1 rounded-full border bg-surface-subtle py-0.5 pl-2.5 pr-1 text-xs font-medium">
                    {descricao}
                    <button
                      type="button"
                      onClick={() => remover(campo)}
                      className="inline-flex size-7 items-center justify-center rounded-sm text-muted-foreground hover:bg-background hover:text-foreground"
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
