import { expect, test } from "@playwright/test";

import { validarCnpj, validarFormatoCnpj } from "../src/lib/cnpj";
import { descreverFiltros, validarFiltros } from "../src/lib/filtros-emendas";
import { formatarCnpj } from "../src/lib/formatacao";

import { esperarConteudo, excessoHorizontal, exigirCredenciais, violacoesGraves } from "./apoio";
import { CNPJ_ORGANIZACAO, CNPJ_SINTETICO, simularApi } from "./simulada";

test.describe("Validação de CNPJ igual à do backend (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  const validos: [string, string][] = [
    ["11.804.208/0001-80", "11804208000180"],
    ["11804208000180", "11804208000180"],
    [" 11 804 208 0001 80 ", "11804208000180"],
    ["99.999.999/0001-91", "99999999000191"],
    // CNPJ alfanumérico (IN RFB 2.229/2024): exemplo oficial do manual Serpro/Receita
    ["12.ABC.345/01DE-35", "12ABC34501DE35"],
    ["12ABC34501DE35", "12ABC34501DE35"],
    // minúsculas são aceitas e enviadas à API em maiúsculas
    ["12.abc.345/01de-35", "12ABC34501DE35"],
    [" 12 abc 345 01de 35 ", "12ABC34501DE35"],
  ];
  for (const [entrada, esperado] of validos) {
    test(`“${entrada}” é aceito`, () => {
      expect(validarCnpj(entrada)).toEqual({ ok: true, cnpj: esperado });
    });
  }

  const invalidos: [string, RegExp][] = [
    ["", /Informe/],
    ["11.804.208/0001-81", /dígitos verificadores/],
    ["11.804.208/0001-08", /dígitos verificadores/],
    // DV errado no alfanumérico (35 → 36 e 53)
    ["12.ABC.345/01DE-36", /dígitos verificadores/],
    ["12.ABC.345/01DE-53", /dígitos verificadores/],
    ["00000000000000", /inválido/],
    ["11111111111111", /inválido/],
    ["1180420800018", /14 caracteres/],
    ["118042080001800", /14 caracteres/],
    // os 2 últimos caracteres (DV) são sempre algarismos
    ["11.804.208/0001-8A", /14 caracteres/],
    ["12.ABC.345/01DE-3E", /14 caracteres/],
    ["11_804_208_0001_80", /14 caracteres/],
    // CPF mascarado pela fonte e CPF completo nunca passam por CNPJ
    ["***.123.456-**", /14 caracteres/],
    ["123.456.789-09", /14 caracteres/],
    // letras fora de A–Z (acentos) não fazem parte do alfabeto do CNPJ
    ["12.ÁBC.345/01DE-35", /14 caracteres/],
  ];
  for (const [entrada, mensagem] of invalidos) {
    test(`“${entrada}” é recusado`, () => {
      const resultado = validarCnpj(entrada);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) expect(resultado.erro).toMatch(mensagem);
    });
  }

  test("formato sem DV (filtros) e máscara única para numérico e alfanumérico", () => {
    expect(validarFormatoCnpj("12.abc.345/01de-36")).toEqual({ ok: true, cnpj: "12ABC34501DE36" });
    expect(validarFormatoCnpj("***.123.456-**").ok).toBe(false);
    expect(formatarCnpj("12ABC34501DE35")).toBe("12.ABC.345/01DE-35");
    expect(formatarCnpj("11804208000180")).toBe("11.804.208/0001-80");
    expect(formatarCnpj("***123456**")).toBe("***123456**");
  });

  test("filtro do radar aceita alfanumérico e normaliza para maiúsculas (mesma regra dos convênios)", () => {
    expect(validarFiltros({ cnpj: "12.abc.345/01de-35" })).toEqual({ filtros: { cnpj: "12ABC34501DE35" }, erros: {} });
    expect(validarFiltros({ cnpj: "123" }).erros.cnpj).toMatch(/14 caracteres/);
    expect(descreverFiltros({ cnpj: "12ABC34501DE35" })).toEqual(["CNPJ do favorecido: 12.ABC.345/01DE-35"]);
  });
});

test.describe("Fornecedores e sanções (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("CNPJ inválido não chega à API; sem consulta, “nada a declarar” não é certidão; 409 explicado", async ({
    page,
  }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/fornecedores");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sanções de fornecedores por CNPJ");
    await expect(page.getByText(/nunca pelo nome/)).toBeVisible();
    await expect(page.getByText("não é certidão negativa", { exact: true })).toBeVisible();

    const campo = page.getByLabel("CNPJ do fornecedor");
    await campo.fill("11.804.208/0001-81");
    await page.getByRole("button", { name: "Ver comprovante" }).click();
    await expect(page.getByText("CNPJ inválido: os dígitos verificadores não conferem.")).toBeVisible();
    await expect(campo).toBeFocused();
    expect(requisicoes.some((r) => r.url.pathname.startsWith("/api/v1/fornecedores/"))).toBe(false);

    await page.getByRole("button", { name: /CNPJ da organização/ }).click();
    await expect(page).toHaveURL(new RegExp(`cnpj=${CNPJ_ORGANIZACAO}`));
    const comprovante = page.getByRole("region", { name: /Comprovante de consulta/ });
    await expect(comprovante).toContainText("Nenhuma consulta realizada para este CNPJ");
    await expect(comprovante).toContainText("Nenhuma consulta realizada");
    await expect(comprovante).toContainText("Não verificada"); // status real da fonte CGU (fixture)
    await expect(page.getByRole("list", { name: "Ressalvas do comprovante" })).toContainText(
      "NÃO equivale a certidão negativa",
    );

    await comprovante.getByRole("button", { name: "Solicitar nova consulta" }).click();
    const aviso = page.getByRole("alert").filter({ hasText: "Consulta indisponível no momento" });
    await expect(aviso).toContainText("integração com a CGU não verificada");
    const post = requisicoes.find((r) => r.metodo === "POST");
    expect(post?.url.pathname).toBe(`/api/v1/fornecedores/${CNPJ_ORGANIZACAO}/sancoes/consultar`);
    expect(post?.cabecalhos["x-csrf-token"]).toBe("fixture-csrf");

    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });

  test("comprovante com registros (SINTÉTICO): situação, vigência, multa e CSV", async ({ page }) => {
    await simularApi(page);
    await page.goto(`/fornecedores?cnpj=${CNPJ_SINTETICO}`);
    await esperarConteudo(page);
    const tabela = page.getByRole("table");
    await expect(tabela.locator("caption")).toContainText("99.999.999/0001-91");
    await expect(tabela.getByRole("row", { name: /CEIS/ })).toContainText("Vigente");
    const cnep = tabela.getByRole("row", { name: /CNEP/ });
    await expect(cnep).toContainText("Encerrada");
    await expect(cnep).toContainText("R$ 12.500,00");
    await expect(page.getByText("Nome registrado na base: EMPRESA SINTÉTICA LTDA (FIXTURE)", { exact: false })).toBeVisible();

    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Baixar comprovante (CSV)" }).click();
    expect((await download).suggestedFilename()).toBe("comprovante-sancoes.csv");
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });

  test("CNPJ alfanumérico: o campo aceita letras (sem teclado numérico), mostra a máscara e envia em maiúsculas", async ({
    page,
  }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/fornecedores");
    await esperarConteudo(page);
    const campo = page.getByLabel("CNPJ do fornecedor");
    await expect(campo).not.toHaveAttribute("inputmode", "numeric");
    await campo.fill("12.abc.345/01de-36");
    await expect(campo).toHaveValue("12.ABC.345/01DE-36");
    await page.getByRole("button", { name: "Ver comprovante" }).click();
    await expect(page.getByText("CNPJ inválido: os dígitos verificadores não conferem.")).toBeVisible();
    expect(requisicoes.some((r) => r.url.pathname.startsWith("/api/v1/fornecedores/"))).toBe(false);

    await campo.fill("12.abc.345/01de-35");
    await page.getByRole("button", { name: "Ver comprovante" }).click();
    await expect(page).toHaveURL(/cnpj=12ABC34501DE35/);
    await expect(page.getByRole("region", { name: /Comprovante de consulta/ })).toContainText("12.ABC.345/01DE-35");
    expect(requisicoes.some((r) => r.url.pathname === "/api/v1/fornecedores/12ABC34501DE35/sancoes")).toBe(true);
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });

  test("CNPJ inválido na URL é ignorado com aviso", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/fornecedores?cnpj=12345678000100");
    await esperarConteudo(page);
    await expect(page.getByText("O CNPJ da URL foi ignorado")).toBeVisible();
    expect(requisicoes.some((r) => r.url.pathname.startsWith("/api/v1/fornecedores/"))).toBe(false);
  });
});

test.describe("Fornecedores e sanções (API real)", () => {
  exigirCredenciais();

  test("comprovante real por CNPJ e status real da fonte CGU", async ({ page }) => {
    const resposta = await page.request.get(`/api/v1/fornecedores/${CNPJ_ORGANIZACAO}/sancoes`);
    expect(resposta.ok()).toBeTruthy();
    const comprovante = (await resposta.json()) as { resultado: string; ressalvas: string[] };
    const fontes = (await (await page.request.get("/api/v1/integracoes")).json()) as {
      codigo: string;
      status: string;
    }[];
    const cgu = fontes.find((f) => f.codigo === "cgu.api");

    await page.goto(`/fornecedores?cnpj=${CNPJ_ORGANIZACAO}`);
    await esperarConteudo(page);
    const regiao = page.getByRole("region", { name: /Comprovante de consulta/ });
    await expect(regiao).toContainText(comprovante.resultado);
    await expect(page.getByRole("list", { name: "Ressalvas do comprovante" })).toContainText(
      comprovante.ressalvas[0] ?? "",
    );

    // só solicita a consulta quando a fonte está inativa (o backend responde 409 sem enfileirar)
    if (cgu && cgu.status !== "ativo") {
      await regiao.getByRole("button", { name: "Solicitar nova consulta" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "Consulta indisponível no momento" })).toBeVisible();
    }
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });

  test("a API aceita o CNPJ alfanumérico oficial que o cliente aceita (somente leitura)", async ({ page }) => {
    const cnpj = validarCnpj("12.abc.345/01de-35");
    expect(cnpj).toEqual({ ok: true, cnpj: "12ABC34501DE35" });
    const resposta = await page.request.get("/api/v1/fornecedores/12ABC34501DE35/sancoes");
    expect(resposta.status()).toBe(200);
    expect(((await resposta.json()) as { cnpj: string }).cnpj).toBe("12ABC34501DE35");
    const errado = await page.request.get("/api/v1/fornecedores/12ABC34501DE36/sancoes");
    expect(errado.status()).toBe(422);
    expect((await page.request.get("/api/v1/emendas?cnpj=12ABC34501DE35&limit=1")).status()).toBe(200);
  });

  test("a API recusa o mesmo CNPJ inválido que o cliente recusa", async ({ page }) => {
    const resposta = await page.request.get("/api/v1/fornecedores/11804208000181/sancoes");
    expect(resposta.status()).toBe(422);
    expect(((await resposta.json()) as { codigo?: string }).codigo).toBe("cnpj_invalido");
    expect(validarCnpj("11804208000181").ok).toBe(false);
  });
});
