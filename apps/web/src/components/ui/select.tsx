import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * <select> nativo (acessível por padrão) no estilo dos campos de formulário. `classeCampo` e
 * `classeIcone` ajustam o campo e a seta (ex.: variante escura dentro da gaveta de navegação).
 */
export function Select({
  className,
  classeCampo,
  classeIcone,
  children,
  ...props
}: ComponentProps<"select"> & { classeCampo?: string; classeIcone?: string }) {
  return (
    <span className={cn("relative block", className)}>
      <select
        className={cn(
          "h-10 w-full min-w-0 appearance-none rounded-md border border-input bg-surface pl-3 pr-9",
          "text-base text-foreground md:text-sm",
          "disabled:cursor-not-allowed disabled:opacity-60",
          "aria-invalid:border-danger aria-invalid:ring-1 aria-invalid:ring-danger",
          classeCampo,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground",
          classeIcone,
        )}
      />
    </span>
  );
}
