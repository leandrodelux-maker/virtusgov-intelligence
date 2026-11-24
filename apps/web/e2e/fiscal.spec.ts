import { expect, test } from "@playwright/test";

import {
  descreverMotivoSemPerCapita,
  formatarValorFiscal,
  lerFiltrosFiscalDaUrl,
  populacoesPorExercicio,
  validarFiltrosFiscal,
} from "../src/lib/filtros-fiscal";

import { esperarConteudo, excessoHorizontal, exigirCredenciais, violacoesGraves } from "./apoio";
import { RREO_FIXTURE, simularApi } from "./simulada";

const sp = (texto: string) => texto.replace(/ /g, " ");

test.describe("Inteligência fiscal: regras de exibição (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  test("filtros espelham a API: município e exercício obrigatórios, bimestre 1–6", () => {
    expect(validarFiltrosFiscal({ municipio_ibge: "5213400", exercicio: "2024", periodo: "6" })).toEqual({
      filtros: { municipio_ibge: "5213400", exercicio: 2024, periodo: 6 },
      erros: {},
    });
    const { erros } = validarFiltrosFiscal({ municipio_ibge: "52134", exercicio: "1999", periodo: "7" });
    expect(Object.keys(erros).sort()).toEqual(["exercicio", "municipio_ibge", "periodo"]);
    // ausência na URL não é "inválido" (a tela usa padrões); valor errado é
    expect(lerFiltrosFiscalDaUrl(new URLSearchParams("")).invalidos).toEqual([]);
    expect(lerFiltrosFiscalDaUrl(new URLSearchParams("exercicio=20x4")).invalidos).toEqual(["exercicio"]);
  });

  test("unidade decide o formato; per capita só existe para R$, com motivo", () => {
    expect(sp(formatarValorFiscal("25700000", "BRL"))).toBe("R$ 25.700.000,00");
    expect(sp(formatarValorFiscal("-1234.5", "BRL"))).toBe("-R$ 1.234,50");
    expect(formatarValorFiscal("20.68", "percentual")).toBe("20,68%");
    expect(formatarValorFiscal(null, "BRL")).toBe("Não informado");
    expect(formatarValorFiscal("0", "BRL")).not.toBe("Não informado"); // zero informado ≠ ausência
    expect(descreverMotivoSemPerCapita("unidade percentual")).toMatch(/percentual/);
    expect(descreverMotivoSemPerCapita("população do exercício não informada")).toMatch(/População/);
  });

  test("denominador por exercício, sem escolher entre populações divergentes", () => {
    const base = RREO_FIXTURE.observacoes[0]!;
    expect(
      populacoesPorExercicio([
        base,
        { ...base, exercicio: 2023, populacao: null },
        { ...base, populacao: 1701 },
        { ...base, populacao: 1800 },
      ]),
    ).toEqual([
      { exercicio: 2023, populacoes: [null] },
      { exercicio: 2024, populacoes: [1701, 1800] },
    ]);
  });
});

test.describe("Inteligência fiscal (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("RREO: unidade, per capita com motivo, denominador com ano, série em gráfico + tabela e entregas", async ({
    page,
  }) => {
    const { requisicoes } = await simularApi(page);
    // sem parâmetros: município da organização e exercício padrão (ano anterior)
    await page.goto("/fiscal");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Execução orçamentária (RREO)");
    await expect(page.getByLabel("Município (código IBGE)")).toHaveValue("5213400");
    await expect(page.getByText("Nenhuma observação do RREO para o recorte")).toBeVisible();
    await expect(page.getByText(/Ausência na base não significa valor\s+zero/)).toBeVisible();

    await page.getByLabel("Exercício", { exact: true }).fill("2024");
    await page.getByLabel("Período (bimestre)").selectOption("6");
    await page.getByRole("button", { name: "Consultar RREO" }).click();
    await expect(page).toHaveURL(/municipio_ibge=5213400&exercicio=2024&periodo=6/);
    await expect(page.getByText(/População informada pelo SICONFI para o exercício 2024: 1\.701 habitantes/)).toBeVisible();

    await page.getByLabel("Coluna do demonstrativo").selectOption({ label: "Todas as colunas" });
    const tabela = page.getByRole("table").filter({ hasText: "Observações" }).first();
    const brl = page.getByRole("row", { name: /RECEITAS \(EXCETO INTRA-ORÇAMENTÁRIAS\) \(I\).*PREVISÃO INICIAL/ });
    await expect(brl).toContainText("R$ (BRL)");
    await expect(brl).toContainText("R$ 25.700.000,00");
    await expect(brl).toContainText("R$ 15.108,76");
    const pct = page.getByRole("row", { name: /% \(b\/a\)/ });
    await expect(pct).toContainText("Percentual (%)");
    await expect(pct).toContainText("20,68%");
    await expect(pct).toContainText("Não se aplica: valor percentual");
    const ausente = page.getByRole("row", { name: /RECEITAS CORRENTES/ });
    await expect(ausente).toContainText("Não informado");
    await expect(ausente).toContainText("Valor não informado pela fonte");
    await expect(tabela).toBeVisible();

    // série: gráfico (decorativo) + tabela equivalente
    const serie = page.getByRole("region", { name: /Série comparável/ });
    await expect(serie.locator("[aria-hidden=true] svg").first()).toBeVisible();
    await expect(serie.getByRole("table")).toContainText("2024 · 6º bimestre");
    await expect(serie.getByRole("table")).toContainText("1.701");
    expect(requisicoes.some((r) => r.url.pathname === "/api/v1/fiscal/serie")).toBe(true);

    await pct.getByRole("button", { name: /Ver série/ }).click();
    await expect(serie.getByRole("heading", { level: 2 })).toContainText("% (b/a)");
    await expect(serie.getByRole("table")).toContainText("20,68%");

    await expect(page.getByRole("region", { name: /Entregas do ente ao SICONFI/ }).getByRole("table")).toContainText(
      "Relatório Resumido de Execução Orçamentária",
    );
    await expect(page.getByText(/Fonte:/).last()).toContainText("SICONFI");

    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });
});

test.describe("Inteligência fiscal (API real)", () => {
  exigirCredenciais();

  test("Moiporá (5213400), RREO 2024, 6º bimestre: valores, unidade e per capita iguais aos da API", async ({
    page,
  }) => {
    const resposta = await page.request.get("/api/v1/fiscal/rreo?municipio_ibge=5213400&exercicio=2024&periodo=6");
    expect(resposta.ok()).toBeTruthy();
    const rreo = (await resposta.json()) as {
      observacoes: {
        conta: string | null;
        conta_codigo: string;
        coluna: string;
        unidade: string;
        valor: string | null;
        populacao: number | null;
        per_capita: string | null;
        anexo: string;
      }[];
    };
    test.skip(rreo.observacoes.length === 0, "Sem RREO de Moiporá 2024/6 no banco de desenvolvimento.");
    const anexo = rreo.observacoes[0]!.anexo;
    const brl = rreo.observacoes.find((o) => o.anexo === anexo && o.unidade === "BRL" && o.valor !== null)!;

    await page.goto("/fiscal?municipio_ibge=5213400&exercicio=2024&periodo=6");
    await esperarConteudo(page);
    if (brl.populacao !== null) {
      await expect(
        page.getByText(new RegExp(`exercício 2024: ${new Intl.NumberFormat("pt-BR").format(brl.populacao).replace(".", "\\.")} habitantes`)),
      ).toBeVisible();
    }
    await page.getByLabel("Coluna do demonstrativo").selectOption({ label: brl.coluna });
    await page.getByLabel("Buscar conta").fill(brl.conta_codigo);
    const linha = page.getByRole("row", { name: new RegExp(brl.conta_codigo) }).first();
    await expect(linha).toContainText(sp(formatarValorFiscal(brl.valor, "BRL")));
    if (brl.per_capita) await expect(linha).toContainText(sp(formatarValorFiscal(brl.per_capita, "BRL")));
    await expect(page.getByRole("region", { name: /Série comparável/ }).getByRole("table")).toBeVisible();
    await expect(page.getByText(/Fonte:/).last()).toContainText("SICONFI");
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });
});
