import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { esperarPagina, excessoHorizontal, exigirCredenciais, PAGINAS_PRINCIPAIS } from "./apoio";

const TAGS_WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Espera o conteúdo assíncrono assentar (sem esqueletos de carregamento visíveis). */
async function esperarConteudo(page: Page) {
  await esperarPagina(page);
  await expect(page.locator('main [role="status"][aria-live="polite"] .sr-only', { hasText: /Carregando/ })).toHaveCount(0);
}

async function violacoesGraves(page: Page) {
  const resultado = await new AxeBuilder({ page }).withTags(TAGS_WCAG).analyze();
  return resultado.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => ({
      regra: v.id,
      impacto: v.impact,
      descricao: v.help,
      alvos: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
    }));
}

test.describe("Acessibilidade e responsividade (API real)", () => {
  exigirCredenciais();

  for (const pagina of PAGINAS_PRINCIPAIS) {
    test(`axe sem violações graves/críticas em ${pagina.caminho}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(pagina.caminho);
      await esperarConteudo(page);
      expect(await violacoesGraves(page)).toEqual([]);
    });

    test(`sem rolagem horizontal em ${pagina.caminho}`, async ({ page }) => {
      await page.goto(pagina.caminho);
      await esperarConteudo(page);
      expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
    });
  }

  test("axe sem violações graves/críticas no tema escuro e com a paleta aberta", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/integracoes");
    await esperarConteudo(page);
    await expect(page.locator("html")).toHaveClass(/(^|\s)dark(\s|$)/);
    expect(await violacoesGraves(page)).toEqual([]);

    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Busca global" })).toBeVisible();
    expect(await violacoesGraves(page)).toEqual([]);
  });
});
