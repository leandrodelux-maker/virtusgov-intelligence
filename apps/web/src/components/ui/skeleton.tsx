import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/** Bloco de carregamento (decorativo; o estado é anunciado por quem o usa). */
export function Skeleton({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      aria-hidden="true"
      className={cn("block rounded-sm bg-surface-muted motion-safe:animate-pulse", className)}
      {...props}
    />
  );
}
