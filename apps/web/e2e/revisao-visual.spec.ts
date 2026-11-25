import { expect, test, type Locator, type Page } from "@playwright/test";

import { esperarConteudo, excessoHorizontal, violacoesGraves } from "./apoio";
import { simularApi } from "./simulada";
import { SLUG_FIXTURE } from "./simulada-saas";

/**
 * Critérios de aceite da revisão visual do Gemini (docs/revisoes/relatorio-gemini-2026-11-24.md),
 * conferidos com a API simulada (fixtures rotuladas) em 360, 768 e 1440 px. As larguras são
 * definidas em cada teste (o projeto "mobile" não repete estes casos).
 */

async function caixa(alvo: Locator) {
  const box = await alvo.boundingBox();
  if (!box) throw new Error("elemento sem caixa (invisível)");
  return box;
}

/** Soma das células (com col-span) é múltipla do número de colunas: nenhum vão cinza na grade. */
async function vaosNasGrades(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problemas: string[] = [];
    for (const grade of Array.from(document.querySelectorAll<HTMLElement>("dl.bg-border, ul.bg-border"))) {
      const estilo = getComputedStyle(grade);
      if (estilo.display !== "grid" || grade.offsetParent === null) continue;
      const colunas = estilo.gridTemplateColumns.split(" ").filter(Boolean).length;
      let celulas = 0;
      for (const filho of Array.from(grade.children) as HTMLElement[]) {
        const fim = getComputedStyle(filho).gridColumnEnd;
        celulas += fim.startsWith("span ") ? Number(fim.slice(5)) : 1;
      }
      if (colunas > 1 && celulas % colunas !== 0) {
        problemas.push(`${grade.parentElement?.id || grade.tagName}: ${celulas} células em ${colunas} colunas`);
      }
    }
    return problemas;
  });
}

test.describe("Revisão visual do Gemini (API simulada)", () => {
  test.skip(({ isMobile }) => isMobile, "As larguras (360, 768 e 1440 px) são definidas em cada teste.");

  test("REV-02/05: paleta no celular tem botão de fechar, sem dicas de teclado, e destaca o item selecionado", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await simularApi(page);
    await page.goto("/painel");
    await esperarConteudo(page);
    const buscar = page.getByRole("banner").getByRole("button", { name: /Buscar/ });
    await buscar.click();
    const paleta = page.getByRole("dialog", { name: "Busca global" });
    const fechar = paleta.getByRole("button", { name: "Fechar busca" });
    await expect(fechar).toBeVisible();
    await expect(paleta.getByText("Esc para fechar")).toBeHidden();
    const selecionado = paleta.locator('[cmdk-item][data-selected="true"]').first();
    await expect(selecionado).toBeVisible();
    expect(await selecionado.evaluate((el) => getComputedStyle(el).boxShadow)).toContain("inset");
    await fechar.click();
    await expect(paleta).toBeHidden();
    await expect(buscar).toBeFocused();
  });

  test("REV-01/11/16: rodapé do diálogo sempre visível, ordem [Cancelar] [Ação] e slug esperado na ajuda", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await simularApi(page);
    await page.goto("/configuracoes?aba=encerramento");
    await esperarConteudo(page);
    const painel = page.getByRole("tabpanel", { name: "Encerramento" });
    const campo = painel.getByLabel("Identificador (slug) da organização");
    await expect(painel.getByText(`Digite exatamente: ${SLUG_FIXTURE}`, { exact: false })).toBeVisible();
    await expect(campo).toHaveValue(""); // a ajuda não preenche o campo
    await campo.fill(SLUG_FIXTURE);
    await painel.getByLabel(/Entendo que, após a execução/).check();
    await painel.getByRole("button", { name: "Solicitar encerramento…" }).click();
    const dialogo = page.getByRole("dialog", { name: "Confirmar o pedido de encerramento" });
    const confirmar = dialogo.getByRole("button", { name: "Confirmar o pedido" });
    const cancelar = dialogo.getByRole("button", { name: "Cancelar" });

    for (const altura of [640, 420]) {
      await page.setViewportSize({ width: 360, height: altura });
      const d = await caixa(dialogo);
      const c = await caixa(confirmar);
      expect(c.y + c.height, `botão dentro do diálogo em 360×${altura}`).toBeLessThanOrEqual(d.y + d.height + 0.5);
      expect(c.y + c.height, `botão na tela em 360×${altura}`).toBeLessThanOrEqual(altura);
      expect((await caixa(cancelar)).x).toBeLessThan(c.x);
    }
  });

  test("REV-03: legenda da tabela dentro da moldura, <caption> preservada e foco interno da região", async ({ page }) => {
    await simularApi(page);
    for (const largura of [1440, 768, 360]) {
      await page.setViewportSize({ width: largura, height: 900 });
      await page.goto("/compras/contratacoes?municipio_ibge=5213400");
      await esperarConteudo(page);
      const regiao = page.locator('[role="region"][tabindex="0"]').first();
      await expect(regiao).toBeVisible();
      const moldura = regiao.locator("..");
      const legenda = moldura.locator(':scope > div[aria-hidden="true"]').first();
      const m = await caixa(moldura);
      const l = await caixa(legenda);
      expect(l.x + l.width, `legenda dentro da moldura em ${largura} px`).toBeLessThanOrEqual(m.x + m.width + 0.5);
      await expect(regiao.locator("caption")).toHaveCount(1);
      await regiao.focus();
      const foco = await regiao.evaluate((el) => ({
        visivel: el.matches(":focus-visible"),
        estilo: getComputedStyle(el).outlineStyle,
        offset: getComputedStyle(el).outlineOffset,
      }));
      if (foco.visivel) expect(foco).toMatchObject({ estilo: "solid", offset: "-2px" });
      expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
    }
  });

  test("REV-04/10: abas em pílulas abaixo de xl (sem sublinhado solto) e painel com foco visível", async ({ page }) => {
    await simularApi(page);
    for (const largura of [360, 768, 1440]) {
      await page.setViewportSize({ width: largura, height: 900 });
      await page.goto("/configuracoes");
      await esperarConteudo(page);
      const ativa = page.getByRole("tab", { selected: true });
      const sublinhado = await ativa.evaluate((el) => getComputedStyle(el, "::after").content);
      if (largura < 1280) expect(sublinhado, `sem sublinhado em ${largura} px`).toBe("none");
      else expect(sublinhado, "sublinhado clássico em 1440 px").not.toBe("none");
    }
    await ativaParaPainel(page);
  });

  test("REV-10: as duas seções de compras ficam na mesma linha em 360 px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await simularApi(page);
    await page.goto("/compras/contratacoes");
    await esperarConteudo(page);
    const nav = page.getByRole("navigation", { name: "Seções de compras e preços" });
    const [a, b] = await nav.getByRole("link").all();
    expect(a && b).toBeTruthy();
    expect(Math.abs((await caixa(a!)).y - (await caixa(b!)).y)).toBeLessThan(1);
  });

  test("REV-14: atalho do município parece botão e mostra o estado ativo", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await simularApi(page);
    await page.goto("/compras/contratacoes");
    await esperarConteudo(page);
    const atalho = page.getByRole("button", { name: /Usar município da organização/ });
    expect(await atalho.evaluate((el) => getComputedStyle(el).borderTopWidth)).not.toBe("0px");
    const antes = await atalho.evaluate((el) => getComputedStyle(el).backgroundColor);
    await atalho.click();
    await expect(page).toHaveURL(/municipio_ibge=5213400/);
    const ativo = page.getByRole("button", { name: /Usar município da organização/ });
    await expect(ativo).toHaveAttribute("aria-pressed", "true");
    expect(await ativo.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(antes);
  });

  test("REV-19: grades do painel sem vãos em 360, 768 e 1440 px", async ({ page }) => {
    await simularApi(page);
    for (const largura of [360, 768, 1440]) {
      await page.setViewportSize({ width: largura, height: 900 });
      await page.goto("/painel");
      await esperarConteudo(page);
      expect(await vaosNasGrades(page), `vãos em ${largura} px`).toEqual([]);
      expect(await violacoesGraves(page)).toEqual([]);
    }
  });

  test("REV-23: o favicon responde 200", async ({ page }) => {
    const resposta = await page.request.get("/favicon.ico");
    expect(resposta.status()).toBe(200);
    expect(resposta.headers()["content-type"]).toMatch(/image\//);
  });
});

/** REV-04: do botão da aba ativa, Tab leva ao painel, que mostra o anel de foco (outline sólido). */
async function ativaParaPainel(page: Page) {
  await page.getByRole("tab", { selected: true }).focus();
  await page.keyboard.press("Tab");
  const painel = page.getByRole("tabpanel");
  await expect(painel).toBeFocused();
  expect(await painel.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
}
