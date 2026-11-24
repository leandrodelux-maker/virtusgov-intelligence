import { NextResponse, type NextRequest } from "next/server";

import { gerarNonce, politicaComNonce } from "@/lib/csp";

const DESENVOLVIMENTO = process.env.NODE_ENV === "development";

/**
 * Proxy (antigo middleware) — CSP com nonce por requisição (P31). O nonce vai na CSP da
 * resposta e da requisição (o Next extrai o `'nonce-…'` do cabeçalho e o aplica aos seus
 * scripts) e em `x-nonce` (lido pelo layout raiz para o script de preferências). A política
 * daqui substitui a de reserva definida em next.config.ts para as rotas abaixo; as demais
 * (estáticos, API pelo rewrite, prefetch) ficam com a de reserva, também sem scripts inline.
 */
export function proxy(request: NextRequest) {
  const nonce = gerarNonce();
  const politica = politicaComNonce(nonce, DESENVOLVIMENTO);

  const cabecalhos = new Headers(request.headers);
  cabecalhos.set("x-nonce", nonce);
  cabecalhos.set("content-security-policy", politica);

  const resposta = NextResponse.next({ request: { headers: cabecalhos } });
  resposta.headers.set("content-security-policy", politica);
  return resposta;
}

export const config = {
  matcher: [
    {
      // tudo, exceto a API (rewrite para o backend), arquivos estáticos e otimização de imagem
      source: "/((?!api/|_next/static|_next/image|favicon.ico).*)",
      // prefetch de rotas (payload RSC, não HTML) dispensa nonce
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
