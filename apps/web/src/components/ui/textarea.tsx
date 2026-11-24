import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/** <textarea> no estilo dos campos de formulário (mesmas bordas, foco e estado inválido). */
export function Textarea({ className, rows = 4, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      rows={rows}
      className={cn(
        "flex w-full min-w-0 rounded-md border border-input bg-surface px-3 py-2",
        // 16px no mobile evita zoom automático do iOS; 14px a partir de md
        "text-base leading-6 text-foreground md:text-sm",
        "placeholder:text-muted-foreground",
        "disabled:cursor-not-allowed disabled:opacity-60",
        "aria-invalid:border-danger aria-invalid:ring-1 aria-invalid:ring-danger",
        className,
      )}
      {...props}
    />
  );
}
