import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { headers } from "next/headers";
import type { ReactNode } from "react";

import { SCRIPT_PREFERENCIAS } from "@/lib/preferencias";
import { urlBase } from "@/lib/servidor";

import { Providers } from "./providers";
import "./globals.css";

const NOME_PRODUTO = "VirtusGov Intelligence";

const fonteDisplay = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

const fonteSans = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const fonteMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

/**
 * Metadados padrão: a área autenticada e as telas de acesso NÃO são indexadas. Só o portal
 * público (`/portal/**`, P36) sobrescreve `robots` com index/follow. `metadataBase` (APP_BASE_URL)
 * torna absolutos canonical e Open Graph.
 */
export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: urlBase(),
    title: { default: NOME_PRODUTO, template: `%s · ${NOME_PRODUTO}` },
    description:
      "Plataforma nacional de inteligência governamental, recursos públicos e governança financeira.",
    applicationName: NOME_PRODUTO,
    robots: { index: false, follow: false },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Nonce da CSP gerado pelo src/proxy.ts a cada requisição (P31). Ler os cabeçalhos torna
  // todas as páginas dinâmicas — requisito do nonce: páginas estáticas não o recebem.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    // O script do <head> aplica tema e barra lateral em <html> antes da primeira pintura;
    // suppressHydrationWarning aceita essa diferença de atributos na hidratação.
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={`${fonteDisplay.variable} ${fonteSans.variable} ${fonteMono.variable}`}
    >
      <head>
        {/* conteúdo fixo, definido no código (sem dado externo); texto puro, sem innerHTML */}
        <script nonce={nonce}>{SCRIPT_PREFERENCIAS}</script>
      </head>
      <body className="min-h-dvh font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
