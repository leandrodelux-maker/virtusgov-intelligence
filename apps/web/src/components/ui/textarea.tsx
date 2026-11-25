import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/** <textarea> no estilo dos campos de formulário (mesmas bordas, foco e estado inválido). */
export function Textarea({ className, rows = 4, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      rows={rows}
      className={cn(
        "flex w-full min-w-0 rounded-lg border border-input bg-surface px-3 py-2",
        // 16px no mobile evita zoom automático do iOS; 14px a partir de md
        "text-base leading-6 text-foreground shadow-[0_1px_2px_rgb(10_22_40/0.03)] transition-colors md:text-sm",
        "placeholder:text-muted-foreground/80 hover:border-foreground/45 focus-visible:border-primary",
        "disabled:cursor-not-allowed disabled:opacity-60",
        "aria-invalid:border-danger aria-invalid:ring-1 aria-invalid:ring-danger",
        className,
      )}
      {...props}
    />
  );
}
