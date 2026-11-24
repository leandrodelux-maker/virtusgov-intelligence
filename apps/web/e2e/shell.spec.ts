import { expect, test } from "@playwright/test";

import {
  abrirNavegacao,
  ehMobile,
  esperarPagina,
  exigirCredenciais,
  MODULOS_FUTUROS,
  PAGINAS_PRINCIPAIS,
} from "./apoio";

test.describe("Shell autenticado (API real)", () => {
  exigirCredenciais();

  test("navega pelas páginas principais pela navegação lateral", async ({ page }) => {
    await page.goto("/painel");
    await esperarPagina(page);

    for (const pagina of PAGINAS_PRINCIPAIS) {
      const navegacao = await abrirNavegacao(page);
      await navegacao.getByRole("link", { name: pagina.rotulo, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${pagina.caminho}(\\?|$)`));
      await esperarPagina(page);
      if ("titulo" in pagina) {
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(pagina.titulo);
      }
      // item ativo identificado para tecnologias assistivas
      const navegacaoAtual = await abrirNavegacao(page);
      await expect(
        navegacaoAtual.getByRole("link", { name: pagina.rotulo, exact: true }),
      ).toHaveAttribute("aria-current", "page");
      await page.keyboard.press("Escape");
    }
  });

  test("módulos futuros aparecem desabilitados com “Em breve” (sem páginas falsas)", async ({
    page,
  }) => {
    await page.goto("/painel");
    await esperarPagina(page);
    const navegacao = await abrirNavegacao(page);
    for (const modulo of MODULOS_FUTUROS) {
      await expect(navegacao.getByRole("link", { name: modulo })).toHaveCount(0);
      const item = navegacao.locator('[aria-disabled="true"]', { hasText: modulo });
      await expect(item).toHaveCount(1);
      await expect(item).toContainText("Em breve");
    }
  });

  test("link “Pular para o conteúdo” é o primeiro foco do teclado", async ({ page }) => {
    await page.goto("/painel");
    await esperarPagina(page);
    await page.keyboard.press("Tab");
    const pular = page.getByRole("link", { name: "Pular para o conteúdo" });
    await expect(pular).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main#conteudo")).toBeFocused();
  });

  test("barra lateral recolhe e mantém os itens acessíveis pelo nome", async ({ page }, info) => {
    test.skip(ehMobile(info), "No celular a navegação é uma gaveta (sem barra recolhível).");
    await page.goto("/painel");
    await esperarPagina(page);
    await page.getByRole("button", { name: "Recolher barra lateral" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-barra-lateral", "recolhida");
    const navegacao = page.getByRole("navigation", { name: "Navegação principal" });
    const municipios = navegacao.getByRole("link", { name: "Municípios", exact: true });
    await municipios.focus();
    await expect(municipios).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/municipios/);
    // preferência persiste após recarregar, sem depender da hidratação
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-barra-lateral", "recolhida");
    await page.getByRole("button", { name: "Expandir barra lateral" }).click();
    await expect(page.locator("html")).not.toHaveAttribute("data-barra-lateral", "recolhida");
  });

  test("paleta de comandos (Ctrl+K) navega por teclado e busca município", async ({ page }) => {
    await page.goto("/painel");
    await esperarPagina(page);

    await page.keyboard.press("Control+k");
    const paleta = page.getByRole("dialog", { name: "Busca global" });
    await expect(paleta).toBeVisible();
    await page.keyboard.type("Central");
    const opcaoCentral = paleta.getByRole("option", { name: /Central de integrações/ });
    await expect(opcaoCentral).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/integracoes/);
    await expect(paleta).toBeHidden();

    await page.keyboard.press("Control+k");
    await expect(paleta).toBeVisible();
    await page.keyboard.type("Moiporá");
    const opcaoMunicipio = paleta.getByRole("option", { name: /Moiporá/ });
    await expect(opcaoMunicipio).toBeVisible();
    await expect(opcaoMunicipio).toContainText("5213400");
    if ((await opcaoMunicipio.getAttribute("aria-selected")) !== "true") {
      await page.keyboard.press("ArrowDown");
    }
    await expect(opcaoMunicipio).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/municipios\/5213400$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Moiporá — GO");

    // Esc fecha e o foco volta para a página
    await page.keyboard.press("Control+k");
    await expect(paleta).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(paleta).toBeHidden();
  });

  test("alternância de tema aplica .dark, persiste e respeita o sistema sem escolha", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/painel");
    await esperarPagina(page);
    const html = page.locator("html");
    await expect(html).not.toHaveClass(/(^|\s)dark(\s|$)/);

    const botao = page.getByRole("button", { name: "Tema escuro" });
    await expect(botao).toHaveAttribute("aria-pressed", "false");
    await botao.click();
    await expect(html).toHaveClass(/(^|\s)dark(\s|$)/);
    await expect(botao).toHaveAttribute("aria-pressed", "true");

    // a escolha persiste e é aplicada antes da hidratação (script no <head>)
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(html).toHaveClass(/(^|\s)dark(\s|$)/);

    // sem escolha explícita, segue prefers-color-scheme
    await page.evaluate(() => window.localStorage.removeItem("virtusgov:tema"));
    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(html).toHaveClass(/(^|\s)dark(\s|$)/);
    await page.emulateMedia({ colorScheme: "light" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(html).not.toHaveClass(/(^|\s)dark(\s|$)/);
  });
});
