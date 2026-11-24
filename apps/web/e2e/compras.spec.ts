import { expect, test } from "@playwright/test";

import {
  filtrosPrecosParaParams,
  lerFiltrosPrecosDaUrl,
  urlPesquisaCsv,
  validarFiltrosPrecos,
} from "../src/lib/filtros-compras";
import { formatarPrecoUnitario } from "../src/lib/formatacao";

import { esperarConteudo, excessoHorizontal, exigirCredenciais, violacoesGraves } from "./apoio";
import { simularApi } from "./simulada";

test.describe("Filtros de compras e preços (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  test("termo obrigatório (3–120) e recortes validados como na API", () => {
    expect(validarFiltrosPrecos({ termo: "pa" }).erros.termo).toMatch(/3 caracteres/);
    expect(validarFiltrosPrecos({ termo: "   " }).erros.termo).toMatch(/Informe/);
    expect(validarFiltrosPrecos({ termo: "!!!" }).erros.termo).toMatch(/letras ou números/);
    const { filtros, erros } = validarFiltrosPrecos({
      termo: "  papel   a4 ",
      uf: "go",
      municipio_ibge: "5213400",
      desde: "2025-01-01",
      ate: "2025-12-31",
      modalidade: "6",
    });
    expect(erros).toEqual({});
    expect(filtros).toEqual({
      termo: "papel a4",
      uf: "GO",
      municipio_ibge: "5213400",
      desde: "2025-01-01",
      ate: "2025-12-31",
      modalidade: 6,
    });
    expect(validarFiltrosPrecos({ termo: "papel", desde: "2025-02-30" }).erros.desde).toBeTruthy();
    expect(validarFiltrosPrecos({ termo: "papel", desde: "2025-05-01", ate: "2025-04-01" }).erros.ate).toMatch(
      /posterior/,
    );
    expect(validarFiltrosPrecos({ termo: "papel", modalidade: "1000" }).erros.modalidade).toBeTruthy();
    expect(validarFiltrosPrecos({ termo: "papel", municipio_ibge: "52134" }).erros.municipio_ibge).toBeTruthy();
  });

  test("URL inválida é descartada e reportada; CSV reproduz os filtros na ordem canônica", () => {
    const { filtros, invalidos } = lerFiltrosPrecosDaUrl(
      new URLSearchParams("modalidade=abc&termo=papel%20a4&uf=XX"),
    );
    expect(filtros).toEqual({ termo: "papel a4" });
    expect(invalidos).toEqual(["uf", "modalidade"]);
    expect(lerFiltrosPrecosDaUrl(new URLSearchParams("")).invalidos).toEqual([]);
    const url = urlPesquisaCsv({ uf: "GO", termo: "papel a4", modalidade: 6 });
    expect(url).toBe("/api/v1/precos/pesquisa.csv?termo=papel+a4&uf=GO&modalidade=6");
    expect(filtrosPrecosParaParams({ termo: "x y" }).toString()).toBe("termo=x+y");
  });

  test("preço unitário com até 4 casas, sem float e sem confundir ausência com zero", () => {
    // o Intl separa "R$" do número com espaço não separável (U+00A0)
    const preco = (valor: string | null) => formatarPrecoUnitario(valor).replace(/ /g, " ");
    expect(preco("0.0125")).toBe("R$ 0,0125");
    expect(preco("23.5200")).toBe("R$ 23,52");
    expect(preco("1234567.8900")).toBe("R$ 1.234.567,89");
    expect(preco("0.30000000000000004")).toBe("R$ 0,30");
    expect(preco(null)).toBe("Não informado");
    expect(preco("0.0000")).toBe("R$ 0,00");
  });
});

test.describe("Compras e preços (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("pesquisa: grupos por unidade, outliers justificados, amostra insuficiente e CSV com os filtros", async ({
    page,
  }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/compras");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pesquisa de preços");
    await expect(page.getByText("Subsídio — não substitui a pesquisa de preços oficial")).toBeVisible();
    await expect(page.getByText("Informe a descrição do item para pesquisar")).toBeVisible();

    // termo curto não chega à API
    await page.getByLabel("Descrição do item").fill("pa");
    await page.getByRole("button", { name: "Pesquisar preços" }).click();
    await expect(page.getByText("Informe ao menos 3 caracteres.")).toBeVisible();
    await expect(page.getByLabel("Descrição do item")).toBeFocused();
    expect(requisicoes.filter((r) => r.url.pathname === "/api/v1/precos/pesquisa")).toHaveLength(0);

    await page.getByLabel("Descrição do item").fill("papel a4");
    await page.getByLabel("UF", { exact: true }).selectOption("GO");
    await page.getByRole("button", { name: "Pesquisar preços" }).click();
    await expect(page).toHaveURL(/termo=papel\+a4&uf=GO/);

    const resma = page.getByRole("region", { name: "Unidade: resma" });
    await expect(resma).toBeVisible();
    await expect(resma).toContainText("5 de 6 valores mantidos");
    await expect(resma).toContainText("Amostra suficiente");
    await expect(resma.locator("dl > div", { hasText: "Mediana" })).toContainText("R$ 23,40");
    await expect(resma.locator("dl > div", { hasText: "Valores (n)" })).toContainText("5");
    const excluidos = resma.getByRole("table").filter({ hasText: "Justificativa da exclusão" });
    await expect(excluidos).toContainText("acima do limite superior 28.3875 (Q3 + 1,5·IQR)");
    await expect(excluidos).toContainText("R$ 89,90");

    const pacote = page.getByRole("region", { name: "Unidade: pacote" });
    await expect(pacote).toContainText("Amostra insuficiente");
    await expect(pacote).toContainText("Amostra insuficiente (2 valor(es)); estatísticas apenas informativas.");
    await expect(pacote).toContainText("(apenas informativas)");

    await expect(page.getByRole("list", { name: "Ressalvas da pesquisa" })).toContainText(
      "não substitui a pesquisa formal",
    );
    await expect(page.getByText(/Fonte:/).last()).toContainText("PNCP");

    // CSV com exatamente os filtros aplicados
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Exportar CSV da pesquisa de preços" }).click();
    expect((await download).suggestedFilename()).toBe("pesquisa-precos.csv");
    const csv = requisicoes.find((r) => r.url.pathname === "/api/v1/precos/pesquisa.csv");
    expect(Object.fromEntries(csv?.url.searchParams ?? [])).toEqual({ termo: "papel a4", uf: "GO" });

    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });

  test("pesquisa sem itens comparáveis explica a cobertura do PNCP", async ({ page }) => {
    await simularApi(page);
    await page.goto("/compras?termo=item%20inexistente");
    await esperarConteudo(page);
    const vazio = page.getByRole("status").filter({ hasText: "Nenhum item comparável encontrado" });
    await expect(vazio).toBeVisible();
    await expect(vazio).toContainText("recortes já sincronizados do PNCP");
    await expect(page.getByRole("link", { name: "Exportar CSV da pesquisa de preços" })).toHaveCount(0);
  });

  test("contratações: proveniência, ausência ≠ zero e filtros na URL", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/compras/contratacoes");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Contratações publicadas no PNCP");
    await expect(
      page.getByRole("navigation", { name: "Seções de compras e preços" }).getByRole("link", { name: "Contratações (PNCP)" }),
    ).toHaveAttribute("aria-current", "page");
    const tabela = page.getByRole("table");
    await expect(tabela.getByRole("columnheader", { name: "Proveniência" })).toBeVisible();
    const segunda = tabela.getByRole("row", { name: /Objeto não informado/ });
    await expect(segunda).toContainText("FIXTURE-1-000102/2025");
    await expect(segunda).toContainText("Não informado"); // valor estimado ausente, nunca R$ 0,00
    await expect(segunda).toContainText("R$ 9.800,00");

    await page.getByRole("button", { name: /Usar município da organização: Moiporá/ }).click();
    await expect(page).toHaveURL(/municipio_ibge=5213400/);
    await expect
      .poll(() => requisicoes.some((r) => r.url.pathname === "/api/v1/contratacoes" && r.url.searchParams.get("municipio_ibge") === "5213400"))
      .toBe(true);
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });
});

test.describe("Compras e preços (API real)", () => {
  exigirCredenciais();

  test("pesquisa de preços com a base real: grupos por unidade ou estado vazio honesto", async ({ page }) => {
    const resposta = await page.request.get("/api/v1/precos/pesquisa?termo=papel");
    expect(resposta.ok()).toBeTruthy();
    const pesquisa = (await resposta.json()) as { grupos: { unidade: string | null }[]; ressalvas: string[] };

    await page.goto("/compras?termo=papel");
    await esperarConteudo(page);
    await expect(page.getByText("Subsídio — não substitui a pesquisa de preços oficial")).toBeVisible();
    if (pesquisa.grupos.length === 0) {
      await expect(page.getByText("Nenhum item comparável encontrado")).toBeVisible();
    } else {
      const primeiro = pesquisa.grupos[0]?.unidade ?? "Unidade não informada";
      await expect(page.getByRole("region", { name: `Unidade: ${primeiro}` })).toBeVisible();
      await expect(page.getByRole("list", { name: "Ressalvas da pesquisa" })).toContainText(
        pesquisa.ressalvas[0] ?? "",
      );
    }
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });

  test("contratações do PNCP com proveniência (ou vazio explicado)", async ({ page }) => {
    const resposta = await page.request.get("/api/v1/contratacoes?limit=1");
    expect(resposta.ok()).toBeTruthy();
    const lista = (await resposta.json()) as { numero_controle_pncp: string }[];
    await page.goto("/compras/contratacoes");
    await esperarConteudo(page);
    if (lista.length === 0) {
      await expect(page.getByText(/Nenhuma contratação/)).toBeVisible();
    } else {
      await expect(page.getByRole("table")).toContainText(lista[0]!.numero_controle_pncp);
    }
    await expect(page.getByText(/Fonte:/).last()).toBeVisible();
  });
});
