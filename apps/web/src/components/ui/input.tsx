import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export function Input({ className, type = "text", ...props }: ComponentProps<"input">) {
  return (
    <input
      type={type}
      className={cn(
        "flex h-10 w-full min-w-0 rounded-lg border border-input bg-surface px-3 py-2",
        // 16px no mobile evita zoom automático do iOS; 14px a partir de md
        "text-base text-foreground shadow-[0_1px_2px_rgb(10_22_40/0.03)] md:text-sm",
        "placeholder:text-muted-foreground/80",
        "transition-colors hover:border-foreground/45 focus-visible:border-primary read-only:bg-surface-muted",
        "disabled:cursor-not-allowed disabled:opacity-60",
        "aria-invalid:border-danger aria-invalid:ring-1 aria-invalid:ring-danger",
        className,
      )}
      {...props}
    />
  );
}
