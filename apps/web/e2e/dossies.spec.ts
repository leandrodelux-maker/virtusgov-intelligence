import { createHash } from "node:crypto";
import fs from "node:fs";

import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  esperarConteudo,
  esperarPagina,
  excessoHorizontal,
  exigirCredenciais,
  violacoesGraves,
} from "./apoio";
import { CSRF_FIXTURE, simularApi } from "./simulada";
import { DOCUMENTO_EM_USO, DOCUMENTO_LIVRE, DOSSIE_FIXTURE } from "./simulada-saas";

/**
 * PDF mínimo gerado no próprio teste (nenhum arquivo versionado): começa com a assinatura
 * "%PDF-", que o servidor usa para confirmar o tipo pelo CONTEÚDO.
 */
const PDF_MINIMO = Buffer.from("%PDF-1.4\n%%EOF\n", "latin1");
const SHA256_PDF = createHash("sha256").update(PDF_MINIMO).digest("hex");

interface SessaoApi {
  permissoes?: string[];
  organizacao_ativa?: string | null;
}

async function exigirEscrita(page: Page) {
  const sessao = (await (await page.request.get("/api/v1/sessao")).json()) as SessaoApi;
  test.skip(
    !sessao.organizacao_ativa || !sessao.permissoes?.includes("buscas.gerenciar"),
    "O usuário E2E não tem permissão de escrita nos dossiês da organização ativa (ex.: papel leitor).",
  );
}

/** Seleciona a aba e devolve o painel correspondente; confere acessibilidade e 360 px. */
async function abrirAba(page: Page, nome: RegExp): Promise<Locator> {
  const aba = page.getByRole("tab", { name: nome });
  await aba.click();
  await expect(aba).toHaveAttribute("aria-selected", "true");
  const painel = page.getByRole("tabpanel", { name: nome });
  await expect(painel).toBeVisible();
  return painel;
}

async function conferirPagina(page: Page) {
  expect(await violacoesGraves(page)).toEqual([]);
  expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
}

test.describe("Exclusão lógica de documento do dossiê (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("excluir pede motivo e confirmação, explica a carência/retenção e mostra a data de expurgo; o documento some", async ({
    page,
  }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto(`/dossies/${DOSSIE_FIXTURE}`);
    await esperarConteudo(page);
    const documentos = page.getByRole("tabpanel", { name: /Documentos/ });
    const cartao = documentos.getByRole("article", { name: DOCUMENTO_LIVRE.titulo });
    await expect(cartao).toBeVisible();
    await cartao.getByRole("button", { name: `Excluir documento “${DOCUMENTO_LIVRE.titulo}”` }).click();
    const dialogo = page.getByRole("dialog", { name: "Excluir documento" });
    await expect(dialogo).toContainText("carência de 30 dias");
    await expect(dialogo).toContainText("reter até 31/12/2026");
    await expect(dialogo.getByLabel("Motivo da exclusão (obrigatório)")).toBeFocused();
    await conferirPagina(page);

    await dialogo.getByLabel("Motivo da exclusão (obrigatório)").fill("abc");
    await dialogo.getByRole("button", { name: "Excluir documento" }).click();
    await expect(dialogo.getByText("Informe o motivo da exclusão (5 a 500 caracteres).")).toBeVisible();
    expect(requisicoes.some((r) => r.url.pathname.endsWith("/excluir"))).toBe(false);

    await dialogo.getByLabel("Motivo da exclusão (obrigatório)").fill("Documento duplicado por engano (FIXTURE).");
    await dialogo.getByRole("button", { name: "Excluir documento" }).click();
    await expect(dialogo).toBeHidden();
    const sucesso = documentos.getByRole("status").filter({ hasText: `Documento “${DOCUMENTO_LIVRE.titulo}” excluído` });
    await expect(sucesso).toContainText("Excluído em 24/11/2026, 12:00");
    await expect(sucesso).toContainText("a partir de 01/01/2027");
    await expect(documentos.getByRole("article", { name: DOCUMENTO_LIVRE.titulo })).toHaveCount(0);
    const envio = requisicoes.find((r) => r.url.pathname === `/api/v1/dossies/${DOSSIE_FIXTURE}/documentos/${DOCUMENTO_LIVRE.id}/excluir`);
    expect(envio?.metodo).toBe("POST");
    expect(JSON.parse(envio?.corpo ?? "{}")).toEqual({ motivo: "Documento duplicado por engano (FIXTURE)." });
    expect(envio?.cabecalhos["x-csrf-token"]).toBe(CSRF_FIXTURE);
    expect(requisicoes.some((r) => r.metodo === "DELETE")).toBe(false);
    await conferirPagina(page);
  });

  test("documento usado como evidência: 409 explicado e o documento permanece", async ({ page }) => {
    await simularApi(page);
    await page.goto(`/dossies/${DOSSIE_FIXTURE}`);
    await esperarConteudo(page);
    const documentos = page.getByRole("tabpanel", { name: /Documentos/ });
    await documentos.getByRole("button", { name: `Excluir documento “${DOCUMENTO_EM_USO.titulo}”` }).click();
    const dialogo = page.getByRole("dialog", { name: "Excluir documento" });
    await dialogo.getByLabel("Motivo da exclusão (obrigatório)").fill("Tentativa de exclusão (FIXTURE).");
    await dialogo.getByRole("button", { name: "Excluir documento" }).click();
    await expect(dialogo.getByRole("alert")).toContainText("é evidência do plano, da elegibilidade ou da execução");
    await expect(dialogo.getByRole("alert")).toContainText("Troque a evidência na aba correspondente");
    await dialogo.getByRole("button", { name: "Cancelar" }).click();
    await expect(documentos.getByRole("article", { name: DOCUMENTO_EM_USO.titulo })).toBeVisible();
  });

  test("leitor não vê a ação de excluir", async ({ page }) => {
    await simularApi(page, { papel: "leitor" });
    await page.goto(`/dossies/${DOSSIE_FIXTURE}`);
    await esperarConteudo(page);
    await expect(page.getByRole("article", { name: DOCUMENTO_LIVRE.titulo })).toBeVisible();
    await expect(page.getByRole("button", { name: /Excluir documento/ })).toHaveCount(0);
  });
});

test.describe("Dossiês (API real)", () => {
  exigirCredenciais();

  test("fluxo: criar dossiê, documento, enviar PDF (versão 1), elegibilidade condicionada e ressalvas", async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    await exigirEscrita(page);
    // nomes únicos: não colidem entre execuções nem entre os projetos desktop/mobile
    const marca = `${Date.now()}-${info.project.name}`;
    const titulo = `Dossiê E2E ${marca}`;
    const tituloDocumento = `Proposta E2E ${marca}`;
    const nomeArquivo = `proposta-e2e-${marca}.pdf`;
    const despesa = `Aquisição de insumos E2E ${marca}`;

    // 1. criar o dossiê
    await page.goto("/dossies");
    await esperarConteudo(page);
    await page.getByRole("button", { name: "Novo dossiê" }).click();
    const dialogo = page.getByRole("dialog", { name: "Novo dossiê" });
    await expect(dialogo).toBeVisible();
    await expect(dialogo.getByLabel("Título")).toBeFocused();
    await dialogo.getByLabel("Título").fill(titulo);
    await dialogo.getByRole("button", { name: "Criar dossiê" }).click();

    await expect(page).toHaveURL(/\/dossies\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(titulo);
    await expect(page.getByText("Plano não registrado").first()).toBeVisible();
    await expect(page.getByText(/ressalvas? no relatório deste dossiê/)).toBeVisible();

    // abas acessíveis por teclado (tabindex móvel, setas, Home/End)
    const abaDocumentos = page.getByRole("tab", { name: /Documentos/ });
    await expect(abaDocumentos).toHaveAttribute("aria-selected", "true");
    await abaDocumentos.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: /Plano de trabalho/ })).toBeFocused();
    await expect(page.getByRole("tab", { name: /Plano de trabalho/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(page.getByRole("tab", { name: /Relatório/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Home");
    await expect(abaDocumentos).toHaveAttribute("aria-selected", "true");
    await expect(abaDocumentos).toBeFocused();

    // 2. registrar documento
    const documentos = page.getByRole("tabpanel", { name: /Documentos/ });
    await documentos.getByLabel("Tipo de documento").selectOption("proposta");
    await documentos.getByLabel("Título do documento").fill(tituloDocumento);
    await documentos.getByRole("button", { name: "Registrar documento" }).click();
    const cartao = documentos.getByRole("article", { name: tituloDocumento });
    await expect(cartao).toBeVisible();
    await expect(cartao).toContainText("Sem arquivo enviado");
    await conferirPagina(page);

    // 3. enviar o PDF como versão 1 (corpo binário) e conferir SHA-256
    await cartao.getByLabel("Arquivo da versão 1").setInputFiles({
      name: nomeArquivo,
      mimeType: "application/pdf",
      buffer: PDF_MINIMO,
    });
    await cartao.getByRole("button", { name: "Enviar versão 1" }).click();
    await expect(cartao.getByText("Versão 1 enviada")).toBeVisible();
    await expect(cartao).toContainText("Versão atual: 1");
    const versoes = cartao.getByRole("table");
    await expect(versoes).toContainText(nomeArquivo);
    await expect(versoes).toContainText("PDF");
    await expect(versoes).toContainText(SHA256_PDF.slice(0, 12));
    await expect(versoes.locator(`code[title="${SHA256_PDF}"]`)).toHaveCount(1);
    await expect(cartao.getByLabel("Arquivo da versão 2")).toBeVisible();
    // tabela de versões (rolável) não cria rolagem horizontal na página em 360 px
    await conferirPagina(page);

    // download autorizado devolve exatamente os bytes enviados
    const download = page.waitForEvent("download");
    await cartao.getByRole("link", { name: `Baixar versão 1 de “${tituloDocumento}”` }).click();
    const arquivo = await download;
    expect(arquivo.suggestedFilename()).toBe(nomeArquivo);
    const caminho = await arquivo.path();
    expect(fs.readFileSync(caminho).equals(PDF_MINIMO)).toBe(true);

    // 4. elegibilidade: "confirmado" sem evidência é barrado; "condicionado" é registrado
    const elegibilidade = await abrirAba(page, /Elegibilidade/);
    await elegibilidade.getByLabel("Despesa", { exact: true }).fill(despesa);
    await elegibilidade.getByRole("radio", { name: "Confirmado documentalmente" }).check();
    await elegibilidade
      .getByLabel("Justificativa", { exact: true })
      .fill("Plano de trabalho ainda não anexado ao dossiê (teste E2E).");
    await elegibilidade.getByRole("button", { name: "Registrar revisão" }).click();
    await expect(
      elegibilidade.getByText(/Confirmação documental exige um documento de evidência/),
    ).toBeVisible();
    await expect(elegibilidade.getByRole("table")).toHaveCount(0);

    await elegibilidade.getByRole("radio", { name: "Condicionado" }).check();
    await elegibilidade.getByRole("button", { name: "Registrar revisão" }).click();
    await expect(elegibilidade.getByText("Revisão registrada", { exact: true })).toBeVisible();
    const linha = elegibilidade.getByRole("row", { name: new RegExp(despesa) });
    await expect(linha).toContainText("Condicionado");
    await expect(linha).toContainText("Sem evidência");
    await conferirPagina(page);

    // 5. relatório: ressalvas em destaque e valores separados
    const relatorio = await abrirAba(page, /Relatório/);
    const ressalvas = relatorio.getByRole("list", { name: "Ressalvas do relatório" });
    await expect(ressalvas).toContainText("Plano de trabalho não anexado");
    await expect(ressalvas).toContainText(despesa);
    for (const termo of [
      "Pagamento federal (CGU)",
      "Créditos conciliados",
      "Créditos registrados",
      "Débitos registrados",
    ]) {
      await expect(relatorio.getByText(termo, { exact: true })).toBeVisible();
    }
    await conferirPagina(page);

    const csv = page.waitForEvent("download");
    await relatorio
      .getByRole("link", { name: "Baixar relatório (CSV)" })
      .click();
    const arquivoCsv = await csv;
    expect(arquivoCsv.suggestedFilename()).toBe("relatorio-dossie.csv");
    expect(fs.readFileSync(await arquivoCsv.path(), "utf8")).toContain("Plano de trabalho não anexado");

    // a aba fica na URL e sobrevive ao recarregamento
    await expect(page).toHaveURL(/aba=relatorio/);
    await page.reload();
    await esperarPagina(page);
    await expect(page.getByRole("tab", { name: /Relatório/ })).toHaveAttribute("aria-selected", "true");

    // as abas restantes também sem violações graves
    await abrirAba(page, /Plano de trabalho/);
    await conferirPagina(page);
    await abrirAba(page, /Execução/);
    await conferirPagina(page);

    // o novo dossiê aparece na lista
    await page.goto("/dossies");
    await esperarConteudo(page);
    await expect(page.getByRole("link", { name: titulo })).toBeVisible();
  });

  test("dossiê inexistente (ou de outra organização) mostra estado vazio", async ({ page }) => {
    await page.goto("/dossies/00000000-0000-7000-8000-000000000000");
    await expect(page.getByText("Dossiê não encontrado")).toBeVisible();
    await expect(page.getByRole("link", { name: "Voltar aos dossiês" })).toBeVisible();
    await conferirPagina(page);
  });
});
