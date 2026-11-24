import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { FieldError } from "./field-error";

export interface OpcaoRadio<T extends string> {
  valor: T;
  rotulo: ReactNode;
  /** Explicação ligada ao radio por aria-describedby (não entra no nome acessível). */
  descricao?: ReactNode;
}

/**
 * Grupo de botões de opção nativos (fieldset + legend): navegação por setas e anúncio do grupo
 * pelo leitor de tela sem JavaScript extra.
 */
export function GrupoRadio<T extends string>({
  id,
  nome,
  legenda,
  opcoes,
  valor,
  aoAlterar,
  erro,
  descricao,
  colunas = 1,
  className,
}: {
  id: string;
  nome: string;
  legenda: ReactNode;
  opcoes: readonly OpcaoRadio<T>[];
  valor: T | "";
  aoAlterar: (valor: T) => void;
  erro?: string;
  descricao?: ReactNode;
  colunas?: 1 | 2;
  className?: string;
}) {
  const idErro = erro ? `${id}-erro` : undefined;
  const idDescricao = descricao ? `${id}-descricao` : undefined;
  return (
    <fieldset
      id={id}
      aria-describedby={[idDescricao, idErro].filter(Boolean).join(" ") || undefined}
      className={cn("min-w-0 space-y-2", className)}
    >
      <legend className="text-sm font-medium leading-none text-foreground">{legenda}</legend>
      {descricao ? (
        <p id={idDescricao} className="text-xs leading-5 text-muted-foreground">
          {descricao}
        </p>
      ) : null}
      <div className={cn("grid gap-2 pt-1", colunas === 2 && "sm:grid-cols-2")}>
        {opcoes.map((opcao) => {
          const idOpcao = `${id}-${opcao.valor}`;
          const idExplicacao = opcao.descricao ? `${idOpcao}-descricao` : undefined;
          const idRotulo = `${idOpcao}-rotulo`;
          const marcado = valor === opcao.valor;
          return (
            <div
              key={opcao.valor}
              className={cn(
                "rounded-md border bg-surface",
                "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring",
                marcado ? "border-primary bg-primary/5" : "border-input hover:bg-surface-muted",
              )}
            >
              {/* só o rótulo nomeia o radio (aria-labelledby); a explicação, também clicável, é
                  ligada por aria-describedby */}
              <label
                htmlFor={idOpcao}
                className="flex cursor-pointer items-start gap-3 px-3 pt-2.5 pb-1 text-sm font-medium leading-5 last:pb-2.5"
              >
                <input
                  id={idOpcao}
                  type="radio"
                  name={nome}
                  value={opcao.valor}
                  checked={marcado}
                  onChange={() => aoAlterar(opcao.valor)}
                  aria-labelledby={idRotulo}
                  aria-describedby={idExplicacao}
                  className="mt-0.5 size-4 shrink-0 accent-[var(--primary)] focus-visible:outline-none"
                />
                <span id={idRotulo} className="min-w-0">
                  {opcao.rotulo}
                </span>
              </label>
              {opcao.descricao ? (
                <label
                  htmlFor={idOpcao}
                  id={idExplicacao}
                  className="block cursor-pointer px-3 pb-2.5 pl-10 text-xs leading-5 text-muted-foreground"
                >
                  {opcao.descricao}
                </label>
              ) : null}
            </div>
          );
        })}
      </div>
      <FieldError id={idErro}>{erro}</FieldError>
    </fieldset>
  );
}
