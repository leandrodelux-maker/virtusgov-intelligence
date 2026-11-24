import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * Selo de status. O texto sempre acompanha a cor (nunca só cor) e usa a cor de primeiro plano,
 * garantindo contraste AA em qualquer fundo; a cor semântica fica na borda e no ícone.
 */
const badgeVariants = cva(
  [
    "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm border px-2 py-0.5",
    "text-xs font-medium leading-5 text-foreground [&_svg]:size-3.5 [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        sucesso: "border-success/50 bg-success/10 [&_svg]:text-success",
        aviso: "border-warning/50 bg-warning/10 [&_svg]:text-warning",
        erro: "border-danger/50 bg-danger/10 [&_svg]:text-danger",
        info: "border-primary/50 bg-primary/10 [&_svg]:text-primary",
        neutro: "border-border bg-surface-muted [&_svg]:text-muted-foreground",
      },
    },
    defaultVariants: { variant: "neutro" },
  },
);

export interface BadgeProps extends ComponentProps<"span">, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
