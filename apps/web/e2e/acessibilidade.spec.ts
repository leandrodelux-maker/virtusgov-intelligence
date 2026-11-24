import { expect, test } from "@playwright/test";

import {
  esperarConteudo,
  excessoHorizontal,
  exigirCredenciais,
  PAGINAS_PRINCIPAIS,
  violacoesGraves,
} from "./apoio";
import { CNPJ_SINTETICO, simularApi, TOKEN_DESCADASTRO_OK } from "./simulada";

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

/**
 * Páginas novas (compras, fornecedores, fiscal, importações, alertas, relatórios e descadastro)
 * com a API SIMULADA (fixtures rotuladas): axe WCAG 2.2 AA sem violações graves/críticas e sem
 * rolagem horizontal, nos temas claro e escuro, em 1440 px (desktop) e 360 px (mobile).
 */
const PAGINAS_SIMULADAS = [
  "/compras?termo=papel%20a4",
  "/compras/contratacoes",
  `/fornecedores?cnpj=${CNPJ_SINTETICO}`,
  "/fiscal?municipio_ibge=5213400&exercicio=2024&periodo=6",
  "/integracoes/importacoes",
  "/alertas",
  "/alertas?aba=assinaturas",
  "/alertas?aba=entregas",
  "/relatorios?inicio=2026-11-01&fim=2026-11-24",
  `/alertas/descadastrar#token=${TOKEN_DESCADASTRO_OK}`,
] as const;

test.describe("Acessibilidade das páginas novas (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const caminho of PAGINAS_SIMULADAS) {
    test(`axe e largura em ${caminho}`, async ({ page }) => {
      await simularApi(page);
      for (const esquema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: esquema });
        await page.goto(caminho);
        await esperarConteudo(page);
        expect(await violacoesGraves(page), `tema ${esquema}`).toEqual([]);
        expect(await excessoHorizontal(page), `tema ${esquema}`).toBeLessThanOrEqual(0);
      }
    });
  }
});
