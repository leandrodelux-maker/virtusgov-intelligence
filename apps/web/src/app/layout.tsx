import type { Metadata } from "next";
import type { ReactNode } from "react";

import { SCRIPT_PREFERENCIAS } from "@/lib/preferencias";

import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "VirtusGov Intelligence", template: "%s · VirtusGov Intelligence" },
  description: "Inteligência pública para a administração brasileira.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // O script do <head> aplica tema e barra lateral em <html> antes da primeira pintura;
    // suppressHydrationWarning aceita essa diferença de atributos na hidratação.
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        {/* conteúdo fixo, definido no código (sem dado externo); texto puro, sem innerHTML */}
        <script>{SCRIPT_PREFERENCIAS}</script>
      </head>
      <body className="min-h-dvh antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
