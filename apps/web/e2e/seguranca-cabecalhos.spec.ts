import { expect, test, type Page } from "@playwright/test";

import { gerarNonce, politicaComNonce, politicaSemNonce } from "../src/lib/csp";

import { esperarConteudo, exigirCredenciais } from "./apoio";

/**
 * CSP com nonce (P31) e portal público indexável (P36): cabeçalhos e metadados conferidos no
 * build de produção em execução (E2E_BASE_URL), sem login e sem alterar dados.
 */

function diretiva(politica: string, nome: string): string | undefined {
  return politica
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith(`${nome} `));
}

/** Registra violações de CSP antes de qualquer script da página (o init script não é afetado pela CSP). */
async function registrarViolacoes(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __violacoesCsp: string[] };
    w.__violacoesCsp = [];
    document.addEventListener("securitypolicyviolation", (e) => {
      w.__violacoesCsp.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
}

async function violacoes(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __violacoesCsp?: string[] }).__violacoesCsp ?? []);
}

test.describe("Política de segurança de conteúdo: regras (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  test("script-src com nonce e strict-dynamic, sem 'unsafe-inline'; 'unsafe-eval' só em desenvolvimento", () => {
    const producao = politicaComNonce("abc123==", false);
    expect(diretiva(producao, "script-src")).toBe("script-src 'self' 'nonce-abc123==' 'strict-dynamic'");
    expect(diretiva(politicaComNonce("abc123==", true), "script-src")).toContain("'unsafe-eval'");
    for (const politica of [producao, politicaSemNonce(false)]) {
      expect(diretiva(politica, "script-src")).not.toContain("unsafe-inline");
      expect(politica).toContain("default-src 'self'");
      expect(politica).toContain("style-src 'self' 'unsafe-inline'");
      expect(politica).toContain("img-src 'self' data: blob:");
      expect(politica).toContain("font-src 'self' data:");
      expect(politica).toContain("connect-src 'self'");
      expect(politica).toContain("object-src 'none'");
      expect(politica).toContain("base-uri 'self'");
      expect(politica).toContain("form-action 'self'");
      expect(politica).toContain("frame-ancestors 'none'");
    }
    expect(diretiva(politicaSemNonce(false), "script-src")).toBe("script-src 'self'");
  });

  test("nonce aleatório de 128 bits em base64", () => {
    const a = gerarNonce();
    const b = gerarNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(a).not.toBe(b);
  });
});

test.describe("CSP com nonce e indexação (servidor real, sem login)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test.skip(({ isMobile }) => isMobile, "Cabeçalhos HTTP: basta executar no projeto desktop.");

  test("páginas HTML: nonce novo a cada requisição, aplicado a todos os scripts, sem 'unsafe-inline'", async ({ request }) => {
    const nonces: string[] = [];
    for (const caminho of ["/entrar", "/entrar", "/solicitar-acesso", "/portal/e2e-portal-inexistente"]) {
      const resposta = await request.get(caminho);
      expect(resposta.status(), caminho).toBe(200);
      const politica = resposta.headers()["content-security-policy"] ?? "";
      const scriptSrc = diretiva(politica, "script-src") ?? "";
      expect(scriptSrc, caminho).toMatch(/^script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'$/);
      const nonce = /'nonce-([^']+)'/.exec(scriptSrc)?.[1] ?? "";
      nonces.push(nonce);
      const html = await resposta.text();
      const scripts = html.match(/<script\b[^>]*>/g) ?? [];
      expect(scripts.length, caminho).toBeGreaterThan(0);
      for (const tag of scripts) expect(tag, `${caminho}: ${tag}`).toContain(`nonce="${nonce}"`);
      expect(resposta.headers()["x-frame-options"]).toBe("DENY");
      expect(resposta.headers()["x-content-type-options"]).toBe("nosniff");
    }
    expect(new Set(nonces).size).toBe(nonces.length);
  });

  test("CSP presente também em robots.txt, sitemap.xml e arquivos estáticos", async ({ request }) => {
    const html = await (await request.get("/entrar")).text();
    const estatico = /src="(\/_next\/static\/[^"]+\.js)"/.exec(html)?.[1];
    expect(estatico).toBeTruthy();
    for (const caminho of ["/robots.txt", "/sitemap.xml", estatico ?? ""]) {
      const resposta = await request.get(caminho);
      expect(resposta.status(), caminho).toBe(200);
      const politica = resposta.headers()["content-security-policy"] ?? "";
      expect(politica, caminho).toContain("default-src 'self'");
      expect(diretiva(politica, "script-src"), caminho).not.toContain("unsafe-inline");
    }
  });

  test("navegador: nenhuma violação de CSP e o script de tema roda com o nonce", async ({ page }) => {
    await registrarViolacoes(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/entrar");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // o script inline de preferências (com nonce) aplicou o tema escuro antes da hidratação
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await page.getByRole("link", { name: "Solicitar acesso institucional" }).click();
    await expect(page).toHaveURL(/\/solicitar-acesso$/);
    await page.goto("/portal/e2e-portal-inexistente");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Portal não encontrado");
    expect(await violacoes(page)).toEqual([]);
  });

  test("robots.txt libera só o portal (e os estáticos) e aponta o sitemap; sitemap é XML válido", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toMatch(/User-Agent: \*/i);
    expect(robots).toContain("Allow: /portal/");
    expect(robots).toContain("Allow: /_next/static/");
    expect(robots).toMatch(/^Disallow: \/$/m);
    expect(robots).not.toContain("Allow: /api");
    expect(robots).toMatch(/^Sitemap: https?:\/\/[^\s]+\/sitemap\.xml$/m);

    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.headers()["content-type"]).toMatch(/xml/);
    const xml = await sitemap.text();
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
    // cada entrada é um portal público; nada da área autenticada
    for (const [, url] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) expect(url).toMatch(/\/portal\/[a-z0-9-]+$/);
  });

  test("área autenticada e telas de acesso: noindex; portal inexistente: noindex", async ({ request }) => {
    for (const caminho of ["/entrar", "/painel", "/solicitar-acesso", "/portal/e2e-portal-inexistente", "/portal/Org_Invalida"]) {
      const html = await (await request.get(caminho)).text();
      expect(html, caminho).toMatch(/<meta name="robots" content="noindex, nofollow"\/>/);
    }
  });
});

test.describe("Portal público indexável (API real)", () => {
  exigirCredenciais();
  test.skip(({ isMobile }) => isMobile, "Metadados: basta executar no projeto desktop.");

  test("portais com publicações: index/follow, canonical, Open Graph e entrada no sitemap", async ({ page }) => {
    const resposta = await page.request.get("/api/v1/publico/portais");
    expect(resposta.ok()).toBeTruthy();
    const portais = (await resposta.json()) as { slug: string; nome: string; atualizado_em: string }[];
    const xml = await (await page.request.get("/sitemap.xml")).text();
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1] ?? "").pathname);
    expect(locs.sort()).toEqual(portais.map((p) => `/portal/${p.slug}`).sort());
    test.skip(portais.length === 0, "Nenhum portal com publicação no ar no banco de desenvolvimento (sitemap vazio conferido).");

    const portal = portais[0]!;
    await page.context().clearCookies();
    await page.goto(`/portal/${portal.slug}`);
    await esperarConteudo(page);
    await expect(page).toHaveTitle(new RegExp(portal.nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/portal/${portal.slug}$`));
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", new RegExp(portal.nome.slice(0, 10)));
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /.+/);
  });
});
