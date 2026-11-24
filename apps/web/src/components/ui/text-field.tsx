import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

import { FieldError } from "./field-error";
import { Input } from "./input";
import { Label } from "./label";

export interface AtributosDoControle {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
}

export interface CampoProps {
  id: string;
  rotulo: ReactNode;
  erro?: string;
  descricao?: ReactNode;
  className?: string;
  children: (controle: AtributosDoControle) => ReactNode;
}

/** Rótulo + controle + descrição + erro, com label/aria-describedby/aria-invalid ligados. */
export function Campo({ id, rotulo, erro, descricao, className, children }: CampoProps) {
  const idDescricao = descricao ? `${id}-descricao` : undefined;
  const idErro = erro ? `${id}-erro` : undefined;
  const descritoPor = [idDescricao, idErro].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={id}>{rotulo}</Label>
      {children({ id, "aria-invalid": erro ? true : undefined, "aria-describedby": descritoPor })}
      {descricao ? (
        <p id={idDescricao} className="text-xs leading-5 text-muted-foreground">
          {descricao}
        </p>
      ) : null}
      <FieldError id={idErro}>{erro}</FieldError>
    </div>
  );
}

export type TextFieldProps = Omit<CampoProps, "children"> &
  Omit<ComponentProps<"input">, "id" | "className" | "children"> & {
    /** Classes do <input> (className aplica-se ao contêiner do campo). */
    classeDoControle?: string;
  };

export function TextField({
  id,
  rotulo,
  erro,
  descricao,
  className,
  classeDoControle,
  ...input
}: TextFieldProps) {
  return (
    <Campo id={id} rotulo={rotulo} erro={erro} descricao={descricao} className={className}>
      {(controle) => <Input {...input} {...controle} className={classeDoControle} />}
    </Campo>
  );
}
