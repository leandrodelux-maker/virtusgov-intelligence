"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { SessaoProvider } from "@/lib/session";
import { useAplicarPreferencias } from "@/lib/tema";

export function Providers({ children }: { children: ReactNode }) {
  useAplicarPreferencias();
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false },
          mutations: { retry: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <SessaoProvider>{children}</SessaoProvider>
    </QueryClientProvider>
  );
}
