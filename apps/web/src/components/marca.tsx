import { cn } from "@/lib/utils";

interface MarcaProps {
  /** "sidebar": sobre fundo navy; "padrao": sobre background/surface. */
  variante?: "sidebar" | "padrao";
  className?: string;
}

/** Símbolo + logotipo "VirtusGov Intelligence". */
export function Marca({ variante = "padrao", className }: MarcaProps) {
  return (
    <span className={cn("inline-flex items-center gap-3", className)}>
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="size-8 shrink-0"
        focusable="false"
      >
        <rect
          x="1"
          y="1"
          width="30"
          height="30"
          rx="4"
          strokeWidth="1.5"
          className="stroke-current opacity-35"
        />
        <path
          d="M9 10.5 16 22l7-11.5"
          strokeWidth="2.5"
          strokeLinecap="square"
          className={variante === "sidebar" ? "stroke-accent" : "stroke-primary"}
        />
      </svg>
      <span className="text-[0.9375rem] leading-none">
        <span className="font-semibold tracking-tight">VirtusGov</span>{" "}
        <span className="font-normal opacity-80">Intelligence</span>
      </span>
    </span>
  );
}
