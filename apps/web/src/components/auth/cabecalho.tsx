import type { ReactNode } from "react";

interface CabecalhoAuthProps {
  /** Rótulo curto acima do título (ex.: "Acesso", "Segurança da conta"). */
  secao?: string;
  titulo: ReactNode;
  descricao?: ReactNode;
}

export function CabecalhoAuth({ secao, titulo, descricao }: CabecalhoAuthProps) {
  return (
    <header className="mb-7 space-y-2">
      {secao ? (
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">{secao}</p>
      ) : null}
      <h1 className="font-display text-2xl font-bold leading-tight tracking-[-0.025em] text-balance text-foreground">
        {titulo}
      </h1>
      {descricao ? (
        <p className="text-sm leading-6 text-muted-foreground text-pretty">{descricao}</p>
      ) : null}
    </header>
  );
}
