"use client";

import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type Estado = "verificando" | "pronto" | "indisponivel";

export function ApiStatus() {
  const { data, isPending } = useQuery({
    queryKey: ["saude", "pronto"],
    queryFn: async (): Promise<Estado> => {
      try {
        const { response } = await api.GET("/api/v1/saude/pronto");
        return response.ok ? "pronto" : "indisponivel";
      } catch {
        return "indisponivel"; // falha de rede
      }
    },
    retry: false,
  });

  const estado: Estado = isPending ? "verificando" : (data ?? "indisponivel");
  const rotulo = {
    verificando: "Verificando disponibilidade do serviço…",
    pronto: "Serviço disponível",
    indisponivel: "Serviço indisponível no momento",
  }[estado];

  return (
    <p role="status" aria-live="polite" className="flex items-center gap-2">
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
