import type { ReactNode } from "react";

import { ShellAutenticado } from "@/components/shell/shell-autenticado";

/** Área autenticada: shell com barra lateral, cabeçalho, busca global e guarda de sessão. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <ShellAutenticado>{children}</ShellAutenticado>;
}
