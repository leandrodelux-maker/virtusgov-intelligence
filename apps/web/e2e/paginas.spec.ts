import { expect, test } from "@playwright/test";

import { abrirNavegacao, ehMobile, esperarPagina, exigirCredenciais } from "./apoio";

const inteiro = new Intl.NumberFormat("pt-BR");

interface IntegracaoApi {
  codigo: string;
  nome: string;
  status: string;
}

test.describe("Páginas com dados reais (API real)", () => {
  exigirCredenciais();

  test("visão geral exibe as contagens reais da API com fonte e atualização", async ({ page }) => {
    const resposta = await page.request.get("/api/v1/visao-geral");
    expect(resposta.ok()).toBeTruthy();
    const visao = (await resposta.json()) as {
      dados_publicos: { municipios: number; ufs: number };
    };
    // base territorial real do IBGE (5.571 municípios na sincronização nacional)
    expect(visao.dados_publicos.municipios).toBeGreaterThan(5000);

    await page.goto("/painel");
    await esperarPagina(page);
    const base = page.getByRole("region", { name: "Base de dados públicos" });
    await expect(base.getByText(inteiro.format(visao.dados_publicos.municipios), { exact: true })).toBeVisible();
    await expect(base.getByText(inteiro.format(visao.dados_publicos.ufs), { exact: true })).toBeVisible();
    await expect(base.getByText(/Fonte:/).first()).toBeVisible();
    await expect(base.getByText(/Última sincronização/).first()).toBeVisible();
    // valores da organização: nunca "R$ 0,00" quando a fonte não informa
    await expect(page.getByRole("region", { name: "Emendas favorecidas à organização" })).toBeVisible();
  });

  test("municípios: buscar “Moiporá” retorna o código IBGE 5213400", async ({ page }) => {
    await page.goto("/municipios");
    await esperarPagina(page);
    await page.getByLabel("Nome do município").fill("Moiporá");
    const linha = page.getByRole("row", { name: /Moiporá/ });
    await expect(linha).toContainText("5213400");
    await expect(linha).toContainText("GO");
    await expect(page).toHaveURL(/busca=Moipor/);

    await linha.getByRole("link", { name: "Moiporá" }).click();
    await expect(page).toHaveURL(/\/municipios\/5213400$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Moiporá — GO");
    await expect(page.getByText(/Fonte:/).first()).toBeVisible();
  });

  test("central de integrações: IBGE ativa, CGU não verificada e histórico", async ({ page }) => {
    const resposta = await page.request.get("/api/v1/integracoes");
    expect(resposta.ok()).toBeTruthy();
    const fontes = (await resposta.json()) as IntegracaoApi[];
    const ibge = fontes.find((f) => f.codigo === "ibge.localidades");
    const cgu = fontes.find((f) => f.codigo === "cgu.api");
    expect(ibge?.status).toBe("ativo");
    expect(cgu?.status).toBe("nao_verificado");

    await page.goto("/integracoes");
    await esperarPagina(page);
    const tabela = page.getByRole("table");
    await expect(tabela.locator("tbody tr")).toHaveCount(fontes.length);
    await expect(tabela.locator("tr", { hasText: ibge!.nome })).toContainText("Ativa");
    await expect(tabela.locator("tr", { hasText: cgu!.nome })).toContainText("Não verificada");

    const botaoHistorico = page.getByRole("button", { name: `Histórico de execuções: ${ibge!.nome}` });
    await botaoHistorico.click();
    const gaveta = page.getByRole("dialog", { name: ibge!.nome });
    await expect(gaveta).toBeVisible();
    await expect(gaveta.getByRole("heading", { name: "Histórico de execuções" })).toBeVisible();
    await expect(
      gaveta.getByRole("table").or(gaveta.getByText("Nenhuma execução registrada para esta fonte.")),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(gaveta).toBeHidden();
    await expect(botaoHistorico).toBeFocused();
  });

  test("radar: estado vazio honesto (ou tabela com proveniência quando houver dados)", async ({
    page,
  }) => {
    const resposta = await page.request.get("/api/v1/emendas?limit=1");
    expect(resposta.ok()).toBeTruthy();
    const pagina = (await resposta.json()) as { items: unknown[] };
    const fontes = (await (await page.request.get("/api/v1/integracoes")).json()) as IntegracaoApi[];
    const cgu = fontes.find((f) => f.codigo === "cgu.api");

    await page.goto("/emendas");
    await esperarPagina(page);

    if (pagina.items.length === 0) {
      const vazio = page.getByRole("status").filter({ hasText: "Nenhuma emenda na base consolidada" });
      await expect(vazio).toBeVisible();
      if (cgu && cgu.status !== "ativo") {
        // explica a ausência com o status real da integração, sem inventar dados
        await expect(vazio).toContainText(cgu.nome);
        await expect(vazio).toContainText(cgu.status === "desativado" ? "Desativada" : "Não verificada");
        await expect(vazio.getByRole("link", { name: "Ver a Central de integrações" })).toBeVisible();
      }
      await expect(page.getByRole("table")).toHaveCount(0);
    } else {
      const tabela = page.getByRole("table");
      await expect(tabela).toBeVisible();
      await expect(tabela.locator("caption")).toContainText("Emendas parlamentares federais");
      await expect(tabela.getByRole("columnheader", { name: "Proveniência" })).toBeVisible();
    }
  });

  test("radar: filtros ficam na URL e no link de exportação", async ({ page }, info) => {
    await page.goto("/emendas");
    await esperarPagina(page);
    await page.getByLabel("Autor").fill("Bancada");
    await page.getByLabel("UF do favorecido").selectOption("GO");
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page).toHaveURL(/autor=Bancada/);
    await expect(page).toHaveURL(/uf=GO/);
    await expect(page.getByText("UF do favorecido: GO")).toBeVisible();

    const exportar = page.getByRole("link", { name: "Exportar CSV" });
    const href = new URL((await exportar.getAttribute("href")) ?? "", page.url());
    expect(href.pathname).toBe("/api/v1/emendas/exportar");
    expect(href.searchParams.get("autor")).toBe("Bancada");
    expect(href.searchParams.get("uf")).toBe("GO");

    // exercício escolhido no cabeçalho (ou na gaveta, no celular) entra no filtro do radar
    if (ehMobile(info)) {
      await abrirNavegacao(page);
      await page.getByRole("dialog", { name: "Menu de navegação" }).getByLabel("Exercício financeiro").selectOption("2025");
      await page.keyboard.press("Escape");
    } else {
      await page.getByRole("banner").getByLabel("Exercício financeiro").selectOption("2025");
    }
    await expect(page).toHaveURL(/ano=2025/);
    await expect(page.getByLabel("Exercício", { exact: true })).toHaveValue("2025");

    // valor inválido não chega à API: mensagem no campo
    await page.getByLabel("CNPJ do favorecido").fill("123");
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page.getByText(/O CNPJ deve ter 14 caracteres/)).toBeVisible();
    await expect(page.getByLabel("CNPJ do favorecido")).toBeFocused();
  });
});
