"use client";

import { useQuery } from "@tanstack/react-query";

import { createApiClient } from "@virtusgov/contracts";
import { cn } from "@/lib/utils";

const api = createApiClient();

type Estado = "verificando" | "pronto" | "indisponivel";

export function ApiStatus() {
  const { data, isPending } = useQuery({
    queryKey: ["saude", "pronto"],
    queryFn: async (): Promise<Estado> => {
      const { response } = await api.GET("/api/v1/saude/pronto");
      return response.ok ? "pronto" : "indisponivel";
    },
    retry: false,
  });

  const estado: Estado = isPending ? "verificando" : (data ?? "indisponivel");
  const rotulo = {
    verificando: "Verificando serviços…",
    pronto: "API e banco de dados operacionais",
    indisponivel: "API ou banco de dados indisponível",
  }[estado];

  return (
    <p role="status" aria-live="polite" className="flex items-center gap-2 text-sm">
      <span
        aria-hidden="true"
        className={cn(
          "inline-block size-2 rounded-full",
          estado === "pronto" && "bg-success",
          estado === "indisponivel" && "bg-danger",
          estado === "verificando" && "bg-muted-foreground animate-pulse",
        )}
      />
      {rotulo}
    </p>
  );
}
