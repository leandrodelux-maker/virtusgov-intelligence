import { ExternalLink } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/** Link para site oficial externo: nova aba, sem referer nem acesso a window.opener. */
export function LinkExterno({
  className,
  children,
  ...props
}: Omit<ComponentProps<"a">, "target" | "rel">) {
  return (
    <a
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline",
        className,
      )}
      {...props}
    >
      {children}
      <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only"> (abre em nova aba)</span>
    </a>
  );
}
