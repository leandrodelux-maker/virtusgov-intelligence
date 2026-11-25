import { cn } from "@/lib/utils";

export type VarianteMarca =
  | "padrao"
  | "horizontal"
  | "vertical"
  | "sidebar"
  | "compacta"
  | "simbolo"
  | "monocromatica"
  | "documento";

/**
 * Símbolo geométrico "Prisma Meridiano" — marca oficial do VirtusGov Intelligence.
 * Dois braços prismáticos entrelaçados (convergência entre fontes públicas oficiais e
 * governança local sem mistura indevida) ao redor de um núcleo analítico calibrado.
 */
export function SimboloVirtusGov({
  className,
  tom = "claro",
}: {
  className?: string;
  /** "claro": para superfícies claras; "escuro": para fundos escuros (sidebar/auth); "mono": herda currentColor. */
  tom?: "claro" | "escuro" | "mono";
}) {
  const corSuperior =
    tom === "mono"
      ? "currentColor"
      : tom === "escuro"
        ? "#2DD4BF"
        : "#07727E";

  const corInferior =
    tom === "mono"
      ? "currentColor"
      : tom === "escuro"
        ? "#E2E8F0"
        : "#0F1D32";

  const corNucleo =
    tom === "mono"
      ? "currentColor"
      : tom === "escuro"
        ? "#5EEAD4"
        : "#0D9488";

  return (
    <svg
      viewBox="0 0 32 32"
      width="32"
      height="32"
      fill="none"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      {/* Braço superior-esquerdo: captação estruturada de fontes públicas oficiais */}
      <path
        d="M5 19.5V9.5L16 3L27 9.5L23.3 11.6L16 7.3L8.7 11.6V17.4L5 19.5Z"
        fill={corSuperior}
      />
      {/* Braço inferior-direito: governança, dossiês e controle interno (simetria 180°) */}
      <path
        d="M27 12.5V22.5L16 29L5 22.5L8.7 20.4L16 24.7L23.3 20.4V14.6L27 12.5Z"
        fill={corInferior}
        fillOpacity={tom === "mono" ? 0.68 : 1}
      />
      {/* Núcleo prismático central: inteligência verificável e integridade documental */}
      <path
        d="M16 11.2L20.2 13.6V18.4L16 20.8L11.8 18.4V13.6L16 11.2Z"
        fill={corNucleo}
      />
      {tom !== "mono" && (
        <path
          d="M16 11.2L20.2 13.6L16 16L11.8 13.6L16 11.2Z"
          fill="#FFFFFF"
          fillOpacity={tom === "escuro" ? 0.28 : 0.22}
        />
      )}
    </svg>
  );
}

/**
 * Marca oficial VirtusGov Intelligence.
 * Suporta todas as variantes do guia de marca: horizontal/padrão, vertical, sidebar,
 * símbolo/compacta, monocromática e documento/relatório.
 */
export function Marca({
  variante = "padrao",
  fundo = "auto",
  className,
}: {
  variante?: VarianteMarca;
  /** Força o contraste do símbolo quando usado sobre fundos escuros explícitos. */
  fundo?: "auto" | "claro" | "escuro";
  className?: string;
}) {
  const apenasSimbolo = variante === "compacta" || variante === "simbolo";
  const ehSidebar = variante === "sidebar";
  const ehMono = variante === "monocromatica";
  const ehVertical = variante === "vertical";
  const ehDocumento = variante === "documento";

  const tomSimbolo: "claro" | "escuro" | "mono" = ehMono
    ? "mono"
    : ehSidebar || fundo === "escuro"
      ? "escuro"
      : "claro";

  const simboloEl =
    tomSimbolo === "claro" && fundo === "auto" ? (
      <>
        <SimboloVirtusGov
          tom="claro"
          className={cn(
            "dark:hidden",
            ehVertical ? "size-11" : ehDocumento ? "size-7" : "size-8",
          )}
        />
        <SimboloVirtusGov
          tom="escuro"
          className={cn(
            "hidden dark:block",
            ehVertical ? "size-11" : ehDocumento ? "size-7" : "size-8",
          )}
        />
      </>
    ) : (
      <SimboloVirtusGov
        tom={tomSimbolo}
        className={cn(
          ehVertical ? "size-11" : ehDocumento ? "size-7" : "size-8",
        )}
      />
    );

  if (apenasSimbolo) {
    return (
      <span
        role="img"
        className={cn("inline-flex items-center justify-center select-none", className)}
        aria-label="VirtusGov Intelligence"
      >
        {simboloEl}
      </span>
    );
  }

  if (ehVertical) {
    return (
      <span
        className={cn(
          "inline-flex flex-col items-center gap-2.5 text-center select-none",
          className,
        )}
      >
        {simboloEl}
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              "font-display text-lg font-bold tracking-[-0.025em]",
              fundo === "escuro" ? "text-white" : "text-foreground",
            )}
          >
            VirtusGov
          </span>{" "}
          <span
            className={cn(
              "mt-1 text-[0.6875rem] font-semibold tracking-[0.18em] uppercase",
              fundo === "escuro" ? "text-teal-300/90" : "text-primary",
            )}
          >
            Intelligence
          </span>
        </span>
      </span>
    );
  }

  if (ehDocumento) {
    return (
      <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
        {simboloEl}
        <span className="flex flex-col leading-tight">
          <span className="font-display text-sm font-bold tracking-[-0.02em] text-foreground">
            VirtusGov{" "}
            <span className="font-medium text-muted-foreground">Intelligence</span>
          </span>
          <span className="text-[0.6875rem] tracking-wide text-muted-foreground">
            Plataforma de Inteligência Governamental
          </span>
        </span>
      </span>
    );
  }

  return (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      {simboloEl}
      <span className="flex min-w-0 flex-col leading-none">
        <span
          className={cn(
            "font-display text-[0.9375rem] font-bold tracking-[-0.02em]",
            ehSidebar || fundo === "escuro"
              ? "text-white"
              : ehMono
                ? "text-current"
                : "text-foreground",
          )}
        >
          VirtusGov
        </span>{" "}
        <span
          className={cn(
            "mt-0.5 text-[0.625rem] font-semibold tracking-[0.16em] uppercase",
            ehSidebar || fundo === "escuro"
              ? "text-teal-300/85"
              : ehMono
                ? "text-current opacity-75"
                : "text-primary",
          )}
        >
          Intelligence
        </span>
      </span>
    </span>
  );
}
