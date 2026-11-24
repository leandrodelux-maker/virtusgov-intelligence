"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

import { cn } from "@/lib/utils";

import { Input } from "./input";
import { Campo, type TextFieldProps } from "./text-field";

/** Campo de senha com botão acessível para mostrar/ocultar o conteúdo. */
export function PasswordField({
  id,
  rotulo,
  erro,
  descricao,
  className,
  classeDoControle,
  ...input
}: Omit<TextFieldProps, "type">) {
  const [visivel, setVisivel] = useState(false);
  return (
    <Campo id={id} rotulo={rotulo} erro={erro} descricao={descricao} className={className}>
      {(controle) => (
        <div className="relative">
          <Input
            {...input}
            {...controle}
            type={visivel ? "text" : "password"}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className={cn("pr-11", classeDoControle)}
          />
          <button
            type="button"
            onClick={() => setVisivel((v) => !v)}
            aria-pressed={visivel}
            aria-controls={id}
            aria-label="Mostrar senha"
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground"
          >
            {visivel ? (
              <EyeOff className="size-4" aria-hidden="true" />
            ) : (
              <Eye className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      )}
    </Campo>
  );
}
