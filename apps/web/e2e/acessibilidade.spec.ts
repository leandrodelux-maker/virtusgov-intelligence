import { expect, test } from "@playwright/test";

import {
  esperarConteudo,
  excessoHorizontal,
  exigirCredenciais,
  PAGINAS_PRINCIPAIS,
  violacoesGraves,
} from "./apoio";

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
