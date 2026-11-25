import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import type { ComponentProps, MouseEvent } from "react";

import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg",
    "text-sm font-medium tracking-[-0.005em] transition-all duration-150 select-none",
    "disabled:pointer-events-none disabled:opacity-50",
    "aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-busy:cursor-progress",
    "[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground shadow-[0_1px_2px_rgb(8_16_30/0.14)] hover:bg-primary-hover active:translate-y-px",
        secondary:
          "border border-input bg-surface text-foreground shadow-[0_1px_2px_rgb(10_22_40/0.04)] hover:border-border-strong hover:bg-surface-subtle active:translate-y-px",
        ghost: "text-foreground hover:bg-surface-muted",
        link: "text-primary underline-offset-4 hover:underline",
        /** Ação destrutiva ou de impacto (sempre precedida de confirmação). */
        perigo:
          "bg-danger text-danger-foreground shadow-[0_1px_2px_rgb(180_35_24/0.2)] hover:bg-danger/90 active:translate-y-px",
      },
      size: {
        sm: "h-9 px-3 text-[0.8125rem]",
        md: "h-10 px-4",
        lg: "h-11 px-5 text-[0.9375rem]",
      },
    },
    compoundVariants: [{ variant: "link", className: "h-auto px-0 shadow-none active:translate-y-0" }],
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  /**
   * Operação em andamento: anuncia aria-busy e bloqueia novos cliques sem usar `disabled`,
   * para o foco do teclado não se perder enquanto a requisição termina.
   */
  carregando?: boolean;
}

export function Button({
  className,
  variant,
  size,
  carregando = false,
  type = "button",
  onClick,
  children,
  ...props
}: ButtonProps) {
  function aoClicar(evento: MouseEvent<HTMLButtonElement>) {
    if (carregando) {
      evento.preventDefault();
      return;
    }
    onClick?.(evento);
  }

  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      aria-busy={carregando || undefined}
      aria-disabled={carregando || props["aria-disabled"] || undefined}
      onClick={aoClicar}
      {...props}
    >
      {carregando ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
