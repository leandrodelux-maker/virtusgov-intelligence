import { cva, type VariantProps } from "class-variance-authority";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

const alertVariants = cva(
  "flex gap-3 rounded-md border border-l-[3px] bg-surface px-4 py-3 text-sm text-foreground",
  {
    variants: {
      variant: {
        erro: "border-l-danger [&>svg]:text-danger",
        aviso: "border-l-warning [&>svg]:text-warning",
        sucesso: "border-l-success [&>svg]:text-success",
        info: "border-l-primary [&>svg]:text-primary",
      },
    },
    defaultVariants: { variant: "info" },
  },
);

const ICONES = { erro: CircleAlert, aviso: TriangleAlert, sucesso: CircleCheck, info: Info };

export interface AlertProps
  extends Omit<ComponentProps<"div">, "title">, VariantProps<typeof alertVariants> {
  titulo?: ReactNode;
}

/**
 * Mensagem contextual. Erros usam role="alert" (anúncio imediato); demais, role="status".
 * Passe `role` explicitamente para sobrescrever.
 */
export function Alert({ className, variant, titulo, children, role, ...props }: AlertProps) {
  const tipo = variant ?? "info";
  const Icone = ICONES[tipo];
  return (
    <div
      role={role ?? (tipo === "erro" ? "alert" : "status")}
      className={cn(alertVariants({ variant: tipo }), className)}
      {...props}
    >
      <Icone className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        {titulo ? <p className="font-semibold leading-5">{titulo}</p> : null}
        {children ? <div className="leading-5 text-pretty">{children}</div> : null}
      </div>
    </div>
  );
}
