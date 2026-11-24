import { expect, test, type Page } from "@playwright/test";

import { validarArquivoCsv, validarMapeamento } from "../src/lib/modelos-importacao";

import { esperarConteudo, excessoHorizontal, exigirCredenciais, violacoesGraves } from "./apoio";
import { simularApi } from "./simulada";

/** CSV SINTÉTICO gerado no teste (nenhum arquivo versionado): 1 linha válida, 1 com erros, 1 duplicada. */
function csvSintetico(marca: string) {
  return Buffer.from(
    [
      "CNPJ;Competencia;Valor;Observacao",
      `11.804.208/0001-80;2025-01;1.500,00;FIXTURE ${marca}`,
      `11.804.208/0001-81;2025-02;15OO;FIXTURE ${marca}`,
      `11.804.208/0001-80;2025-01;1.500,00;FIXTURE ${marca} (repetida)`,
    ].join("\n"),
    "utf8",
  );
}

test.describe("Importações: regras do cliente (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  test("mapeamento exige os campos obrigatórios e só colunas do arquivo", () => {
    const campos = [
      ["cnpj_beneficiario", { tipo: "cnpj", obrigatorio: true }],
      ["valor", { tipo: "valor", obrigatorio: true }],
      ["bloco", { tipo: "texto", obrigatorio: false }],
    ] as const;
    const colunas = ["CNPJ", "Valor"];
    expect(validarMapeamento(campos as never, colunas, { cnpj_beneficiario: "CNPJ", valor: "Valor" })).toEqual({
      mapeamento: { cnpj_beneficiario: "CNPJ", valor: "Valor" },
      erros: {},
    });
    const faltando = validarMapeamento(campos as never, colunas, { cnpj_beneficiario: "CNPJ", bloco: "Inexistente" });
    expect(Object.keys(faltando.erros).sort()).toEqual(["bloco", "valor"]);
  });

  test("arquivo: só .csv, não vazio e dentro do limite", () => {
    expect(validarArquivoCsv(null)).toMatch(/Selecione/);
    expect(validarArquivoCsv({ name: "a.csv", size: 0 })).toMatch(/vazio/);
    expect(validarArquivoCsv({ name: "a.xlsx", size: 10 })).toMatch(/\.csv/);
    expect(validarArquivoCsv({ name: "a.CSV", size: 20 * 1024 * 1024 + 1 })).toMatch(/limite/);
    expect(validarArquivoCsv({ name: "repasses.csv", size: 10 })).toBeUndefined();
  });
});

async function enviarCsv(page: Page, nome: string, buffer: Buffer) {
  await page.getByLabel("Modelo do arquivo").selectOption("repasses_fns");
  await page.getByLabel("Fonte oficial").selectOption("fns");
  await page.getByLabel("Arquivo CSV").setInputFiles({ name: nome, mimeType: "text/csv", buffer });
  await page.getByRole("button", { name: "Enviar para a área de preparação" }).click();
}

test.describe("Importações oficiais (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("fluxo: envio text/csv, mapeamento, erros por campo e duplicadas, aprovação bloqueada e rejeição com nota", async ({
    page,
  }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/integracoes/importacoes");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Importações oficiais");
    await expect(page.getByText("Nada é publicado automaticamente")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Trilha de navegação" })).toContainText("Central de integrações");
    await expect(page.getByText("Nenhum lote de importação nesta organização")).toBeVisible();

    // validação no cliente: nada é enviado sem modelo/fonte/arquivo
    await page.getByRole("button", { name: "Enviar para a área de preparação" }).click();
    await expect(page.getByText("Escolha o modelo do arquivo.")).toBeVisible();
    expect(requisicoes.some((r) => r.metodo === "POST")).toBe(false);

    await enviarCsv(page, "repasses-fns-fixture.csv", csvSintetico("simulada"));
    await expect(page).toHaveURL(/\/integracoes\/importacoes\/[0-9a-f-]{36}$/);
    const envio = requisicoes.find((r) => r.metodo === "POST" && r.url.pathname === "/api/v1/importacoes");
    expect(envio?.cabecalhos["content-type"]).toBe("text/csv");
    expect(envio?.cabecalhos["x-csrf-token"]).toBe("fixture-csrf");
    expect(Object.fromEntries(envio?.url.searchParams ?? [])).toEqual({
      modelo: "repasses_fns",
      fonte: "fns",
      nome: "repasses-fns-fixture.csv",
    });

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("repasses-fns-fixture.csv");
    await expect(page.getByText("Recebido", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("O relatório é gerado ao validar o mapeamento")).toBeVisible();

    // mapeamento: obrigatório sem coluna é barrado no cliente
    await page.getByRole("button", { name: "Validar mapeamento" }).click();
    await expect(page.getByLabel("CNPJ do beneficiário (obrigatório)")).toBeFocused();
    await page.getByLabel("CNPJ do beneficiário (obrigatório)").selectOption("CNPJ");
    await page.getByLabel("Competência (obrigatório)").selectOption("Competencia");
    await page.getByLabel("Valor (obrigatório)").selectOption("Valor");
    await page.getByRole("button", { name: "Validar mapeamento" }).click();
    await expect(page.getByText("Validação concluída")).toBeVisible();

    const relatorio = page.getByRole("region", { name: /Relatório de validação/ });
    await expect(relatorio.getByText("CNPJ do beneficiário: 1")).toBeVisible();
    const problemas = relatorio.getByRole("table");
    await expect(problemas.getByRole("row", { name: /^3 / })).toContainText("CNPJ inválido (dígito verificador)");
    await expect(problemas.getByRole("row", { name: /^3 / })).toContainText("15OO");
    await expect(problemas.getByRole("row", { name: /^4 / })).toContainText("Duplicada");
    await conferir(page);

    // revisão: com erros, só rejeição (com nota obrigatória)
    const revisao = page.getByRole("region", { name: /Revisão humana/ });
    await expect(revisao.getByText("Aprovação indisponível")).toBeVisible();
    await expect(revisao.getByRole("radio", { name: "Aprovar o lote" })).toHaveCount(0);
    await revisao.getByRole("button", { name: "Registrar revisão" }).click();
    await expect(revisao.getByText("Registre uma nota com ao menos 3 caracteres.")).toBeVisible();
    await revisao.getByLabel("Nota da revisão").fill("Linha 3 com CNPJ e valor inválidos (teste simulado).");
    await revisao.getByRole("button", { name: "Registrar revisão" }).click();
    await expect(revisao.getByText("Rejeitado", { exact: true })).toBeVisible();
    await expect(revisao).toContainText("Linha 3 com CNPJ e valor inválidos (teste simulado).");
    const revisaoReq = requisicoes.find((r) => r.url.pathname.endsWith("/revisao"));
    expect(JSON.parse(revisaoReq?.corpo ?? "{}")).toEqual({
      decisao: "rejeitar",
      nota: "Linha 3 com CNPJ e valor inválidos (teste simulado).",
    });
    // depois da revisão, o mapeamento fica só para leitura
    await expect(page.getByRole("button", { name: "Validar mapeamento" })).toHaveCount(0);

    await page.getByRole("link", { name: "Importações", exact: true }).click();
    await expect(page.getByRole("table")).toContainText("repasses-fns-fixture.csv");
    await expect(page.getByRole("table")).toContainText("Rejeitado");
  });

  test("leitor consulta, mas não envia nem revisa", async ({ page }) => {
    await simularApi(page, { papel: "leitor" });
    await page.goto("/integracoes/importacoes");
    await esperarConteudo(page);
    await expect(page.getByText("Acesso somente para consulta")).toBeVisible();
    await expect(page.getByLabel("Arquivo CSV")).toHaveCount(0);
    await conferir(page);
  });

  test("lote inexistente mostra estado vazio", async ({ page }) => {
    await simularApi(page);
    await page.goto("/integracoes/importacoes/00000000-0000-7000-8000-000000000999");
    await expect(page.getByText("Lote não encontrado").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Voltar às importações" })).toBeVisible();
  });
});

async function conferir(page: Page) {
  expect(await violacoesGraves(page)).toEqual([]);
  expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
}

interface SessaoApi {
  permissoes?: string[];
  organizacao_ativa?: string | null;
}

test.describe("Importações oficiais (API real)", () => {
  exigirCredenciais();

  test("lista real de lotes com fonte e status (ou vazio honesto)", async ({ page }) => {
    const resposta = await page.request.get("/api/v1/importacoes");
    expect(resposta.ok()).toBeTruthy();
    const lotes = (await resposta.json()) as { arquivo: string }[];
    await page.goto("/integracoes/importacoes");
    await esperarConteudo(page);
    await expect(page.getByText("Nada é publicado automaticamente")).toBeVisible();
    if (lotes.length === 0) await expect(page.getByText("Nenhum lote de importação nesta organização")).toBeVisible();
    else await expect(page.getByRole("table")).toContainText(lotes[0]!.arquivo);
    await conferir(page);
  });

  test("envio real de CSV SINTÉTICO, validação e rejeição com nota (nada é aprovado)", async ({ page }, info) => {
    test.setTimeout(90_000);
    const sessao = (await (await page.request.get("/api/v1/sessao")).json()) as SessaoApi;
    test.skip(
      !sessao.organizacao_ativa || !sessao.permissoes?.includes("buscas.gerenciar"),
      "O usuário E2E não tem permissão para enviar importações (ex.: papel leitor).",
    );
    const marca = `${Date.now()}-${info.project.name}`;
    await page.goto("/integracoes/importacoes");
    await esperarConteudo(page);
    await enviarCsv(page, `fixture-e2e-${marca}.csv`, csvSintetico(marca));
    await expect(page).toHaveURL(/\/integracoes\/importacoes\/[0-9a-f-]{36}$/);
    await page.getByLabel("CNPJ do beneficiário (obrigatório)").selectOption("CNPJ");
    await page.getByLabel("Competência (obrigatório)").selectOption("Competencia");
    await page.getByLabel("Valor (obrigatório)").selectOption("Valor");
    await page.getByRole("button", { name: "Validar mapeamento" }).click();
    await expect(page.getByText("Validação concluída")).toBeVisible();
    const relatorio = page.getByRole("region", { name: /Relatório de validação/ });
    await expect(relatorio.getByRole("table")).toContainText("cnpj", { ignoreCase: true });
    await conferir(page);

    if (sessao.permissoes?.includes("membros.gerenciar")) {
      const revisao = page.getByRole("region", { name: /Revisão humana/ });
      await revisao.getByLabel("Nota da revisão").fill(`Teste E2E ${marca}: arquivo sintético rejeitado.`);
      await revisao.getByRole("button", { name: "Registrar revisão" }).click();
      await expect(revisao.getByText("Rejeitado", { exact: true })).toBeVisible();
    }
  });
});
