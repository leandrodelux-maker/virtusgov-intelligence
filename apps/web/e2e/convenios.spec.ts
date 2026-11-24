import { expect, test } from "@playwright/test";

import {
  esperarConteudo,
  excessoHorizontal,
  exigirCredenciais,
  violacoesGraves,
} from "./apoio";

interface IntegracaoApi {
  codigo: string;
  nome: string;
  status: string;
}

const ROTULO_STATUS: Record<string, string> = {
  ativo: "Ativa",
  nao_verificado: "Não verificada",
  desativado: "Desativada",
};

test.describe("Convênios (API real)", () => {
  exigirCredenciais();

  test("lista: estado vazio honesto pelo status real da CGU (ou tabela com proveniência)", async ({
    page,
  }) => {
    const resposta = await page.request.get("/api/v1/convenios?limit=1");
    expect(resposta.ok()).toBeTruthy();
    const convenios = (await resposta.json()) as { id: string }[];
    const fontes = (await (await page.request.get("/api/v1/integracoes")).json()) as IntegracaoApi[];
    const cgu = fontes.find((f) => f.codigo === "cgu.api");

    await page.goto("/convenios");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Convênios e instrumentos");

    if (convenios.length === 0) {
      const vazio = page
        .getByRole("status")
        .filter({ hasText: "Nenhum convênio na base consolidada" });
      await expect(vazio).toBeVisible();
      if (cgu && cgu.status !== "ativo") {
        // explica a ausência com o status real da integração, sem inventar dados
        await expect(vazio).toContainText(cgu.nome);
        await expect(vazio).toContainText(ROTULO_STATUS[cgu.status] ?? cgu.status);
        await expect(vazio.getByRole("link", { name: "Ver a Central de integrações" })).toBeVisible();
      }
      await expect(page.getByRole("table")).toHaveCount(0);
    } else {
      const tabela = page.getByRole("table");
      await expect(tabela.locator("caption")).toContainText("Convênios e instrumentos");
      for (const coluna of ["Valor total", "Valor liberado", "Contrapartida", "Vigência", "Proveniência"]) {
        await expect(tabela.getByRole("columnheader", { name: coluna })).toBeVisible();
      }
      await page.goto(`/convenios/${convenios[0]!.id}`);
      await esperarConteudo(page);
      await expect(page.getByRole("heading", { name: "Valores informados pela fonte" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Marcos do instrumento" })).toBeVisible();
      await expect(page.getByText("Pagamento federal não é execução local")).toBeVisible();
      expect(await violacoesGraves(page)).toEqual([]);
      expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
    }
    await expect(page.getByText(/Fonte:/).first()).toBeVisible();
  });

  test("filtros ficam na URL e valores inválidos não chegam à API", async ({ page }) => {
    await page.goto("/convenios");
    await esperarConteudo(page);

    const municipio = page.getByLabel("Município (código IBGE)");
    await municipio.fill("52134");
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page.getByText("O código IBGE tem 7 dígitos.")).toBeVisible();
    await expect(municipio).toBeFocused();
    await expect(page).not.toHaveURL(/municipio_ibge=/);

    await municipio.fill("5213400");
    await page.getByLabel("Somente vigentes").check();
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page).toHaveURL(/municipio_ibge=5213400/);
    await expect(page).toHaveURL(/vigentes=1/);
    await expect(page.getByText("Município (código IBGE): 5213400", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Remover filtro Somente vigentes" }).click();
    await expect(page).not.toHaveURL(/vigentes=/);
    await expect(page).toHaveURL(/municipio_ibge=5213400/);

    // a URL é a fonte da verdade: recarregar mantém o filtro no formulário
    await page.reload();
    await esperarConteudo(page);
    await expect(page.getByLabel("Município (código IBGE)")).toHaveValue("5213400");
  });

  test("convênio inexistente mostra estado vazio", async ({ page }) => {
    await page.goto("/convenios/00000000-0000-7000-8000-000000000000");
    await expect(page.getByText("Convênio não encontrado")).toBeVisible();
    await expect(page.getByRole("link", { name: "Voltar aos convênios" })).toBeVisible();
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });
});
