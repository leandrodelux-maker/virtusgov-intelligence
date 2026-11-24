import { expect, test, type Page } from "@playwright/test";

import {
  avaliarCor,
  descreverStatusFatura,
  formatarRazao,
  itensDeUso,
  tipoImagemPorAssinatura,
  validarFatura,
  validarLogo,
  validarMarca,
} from "../src/lib/regras-saas";

import { esperarConteudo, excessoHorizontal, exigirCredenciais, violacoesGraves } from "./apoio";
import { CSRF_FIXTURE, simularApi } from "./simulada";
import { SHA_EXPORTACAO, SLUG_FIXTURE } from "./simulada-saas";

/** PNG 1×1 SINTÉTICO. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/eL9GtQAAAABJRU5ErkJggg==",
  "base64",
);

async function semProblemasDeLayout(page: Page) {
  expect(await violacoesGraves(page)).toEqual([]);
  expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
}

test.describe("Configurações: regras do cliente (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  test("contraste WCAG da cor da marca com texto branco e texto legível automático", () => {
    const teal = avaliarCor("#087e8b");
    expect(teal?.brancoAA).toBe(true);
    const claro = avaliarCor("#36d4bd");
    expect(claro?.brancoAA).toBe(false);
    expect(claro?.brancoAAGrande).toBe(false);
    expect(claro?.textoLegivel).toBe("#000000");
    expect(avaliarCor("#1a304c")?.textoLegivel).toBe("#ffffff");
    expect(avaliarCor("azul")).toBeNull();
    // truncado: 4,499 nunca aparece como 4,50
    expect(formatarRazao(4.4999)).toBe("4,49:1");
    expect(formatarRazao(21)).toBe("21,00:1");
  });

  test("marca: nome 3–120 ou vazio, cor #RRGGBB ou vazia; logo PNG/JPEG até 256 KB pela assinatura", () => {
    expect(validarMarca({ nome: "", cor: "" }).dados).toEqual({ nome_exibicao: null, cor_primaria: null });
    expect(validarMarca({ nome: "ab", cor: "" }).erros.nome).toBeTruthy();
    expect(validarMarca({ nome: "FMS Moiporá", cor: "#1A304C" }).dados).toEqual({ nome_exibicao: "FMS Moiporá", cor_primaria: "#1a304c" });
    expect(validarMarca({ nome: "", cor: "1a304c" }).erros.cor).toMatch(/#RRGGBB/);
    expect(tipoImagemPorAssinatura(new Uint8Array(PNG.subarray(0, 8)))).toBe("image/png");
    expect(tipoImagemPorAssinatura(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(tipoImagemPorAssinatura(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBeNull();
    expect(validarLogo({ size: 256 * 1024 + 1 })).toMatch(/256 KB/);
    expect(validarLogo({ size: 10 }, new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toMatch(/PNG ou JPEG/);
    expect(validarLogo({ size: PNG.length }, new Uint8Array(PNG.subarray(0, 8)))).toBeUndefined();
  });

  test("uso vs. limite na regra do servidor (uso > limite) e status da fatura vencida", () => {
    const itens = itensDeUso(
      { membros: 3, convites_pendentes: 1, dossies: 21, armazenamento_mb: "512.40", assinaturas_alerta: 2, orcamento_ia_usd: "50.00" },
      { max_membros: 10, max_dossies: 20, max_armazenamento_mb: 1024, max_assinaturas_alerta: 50, max_orcamento_ia_usd: "100.00" },
    );
    const dossies = itens.find((i) => i.chave === "dossies");
    expect(dossies).toMatchObject({ uso: "21", limite: "20", percentual: 105, acima: true });
    expect(itens.find((i) => i.chave === "armazenamento")).toMatchObject({ percentual: 50, acima: false });
    expect(itens.find((i) => i.chave === "orcamento_ia")).toMatchObject({ unidade: "usd", percentual: 50 });
    expect(descreverStatusFatura({ status: "aberta", vencimento: "2026-11-10" }, "2026-11-24")).toEqual({
      rotulo: "Aberta — vencida",
      variante: "erro",
    });
    expect(descreverStatusFatura({ status: "aberta", vencimento: "2026-11-24" }, "2026-11-24").rotulo).toBe("Aberta");
    expect(descreverStatusFatura({ status: "paga", vencimento: "2026-01-01" }, "2026-11-24").rotulo).toBe("Paga");
  });

  test("fatura manual: mês → dia 1, valor em reais exato, vencimento válido", () => {
    expect(validarFatura({ mes: "2026-11", valor: "1.500,00", vencimento: "2026-12-10", observacao: " " }).dados).toEqual({
      mes_referencia: "2026-11-01",
      valor_brl: "1500.00",
      vencimento: "2026-12-10",
      observacao: null,
    });
    expect(validarFatura({ mes: "", valor: "1500.5", vencimento: "2026-02-30", observacao: "" }).erros).toMatchObject({
      mes: expect.any(String),
      valor: expect.stringMatching(/vírgula/),
      vencimento: expect.any(String),
    });
    expect(validarFatura({ mes: "2026-11", valor: "10.000.000,01", vencimento: "2026-12-10", observacao: "" }).erros.valor).toMatch(/limite/);
    expect(validarFatura({ mes: "2026-11", valor: "0,00", vencimento: "2026-12-10", observacao: "" }).erros.valor).toMatch(/maior que zero/);
  });
});

test.describe("Configurações da organização (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("assinatura e uso: plano, cobrança, barras com texto e alerta de excesso", async ({ page }) => {
    await simularApi(page);
    await page.goto("/configuracoes");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Configurações da organização");
    for (const aba of ["Assinatura e uso", "Faturas", "Marca", "Implantação", "Exportação", "Encerramento"]) {
      await expect(page.getByRole("tab", { name: aba })).toBeVisible();
    }
    const painel = page.getByRole("tabpanel", { name: "Assinatura e uso" });
    await expect(painel.getByText("Piloto (FIXTURE)")).toBeVisible();
    await expect(painel.getByText("Definido em contrato (cobrança manual)")).toBeVisible();
    await expect(painel.getByText("Em teste")).toBeVisible();
    const excesso = painel.getByRole("status").filter({ hasText: "Uso acima do limite do plano" });
    await expect(excesso).toContainText("dossiês: 21 de 20");
    await expect(painel.getByText(/^21 de 20/)).toBeVisible();
    await expect(painel.getByText("(105%)")).toBeVisible();
    await expect(painel.getByText("Acima do limite do plano", { exact: true })).toBeVisible();
    await expect(painel.getByText(/512,4 MB de 1\.024 MB/)).toBeVisible();
    await expect(painel.getByText(/Consultado em/)).toBeVisible();
    await semProblemasDeLayout(page);
  });

  test("faturas em reais com vencimento e situação (inclusive vencida)", async ({ page }) => {
    await simularApi(page);
    await page.goto("/configuracoes?aba=faturas");
    await esperarConteudo(page);
    const tabela = page.getByRole("tabpanel", { name: "Faturas" }).getByRole("table");
    const paga = tabela.getByRole("row", { name: /^09\/2026/ });
    await expect(paga).toContainText("R$ 1.500,00");
    await expect(paga).toContainText("Paga");
    await expect(paga).toContainText("OB-FIXTURE-001");
    const aberta = tabela.getByRole("row", { name: /^10\/2026/ });
    await expect(aberta).toContainText("10/11/2026");
    await expect(aberta).toContainText("Aberta — vencida");
    await semProblemasDeLayout(page);
  });

  test("marca: aviso de contraste com texto branco, prévia legível, PUT do nome e da cor", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/configuracoes?aba=marca");
    await esperarConteudo(page);
    const painel = page.getByRole("tabpanel", { name: "Marca" });
    await expect(painel.getByText("Padrão do VirtusGov", { exact: true })).toBeVisible();
    await painel.getByLabel("Nome de exibição (opcional)").fill("FMS Moiporá (FIXTURE)");
    await painel.getByLabel("Cor primária (opcional)").fill("#36D4BD");
    const aviso = painel.getByText("Esta cor não tem contraste suficiente com texto branco");
    await expect(aviso).toBeVisible();
    await expect(painel.getByText(/Contraste com texto branco: 1,85:1/)).toBeVisible();
    await semProblemasDeLayout(page);
    await painel.getByLabel("Cor primária (opcional)").fill("#1a304c");
    await expect(aviso).toBeHidden();
    await expect(painel.getByText(/atende o nível AA para texto normal/)).toBeVisible();
    await painel.getByRole("button", { name: "Salvar nome e cor" }).click();
    await expect(painel.getByText("Marca salva")).toBeVisible();
    const put = requisicoes.find((r) => r.metodo === "PUT" && r.url.pathname === "/api/v1/organizacao/marca");
    expect(JSON.parse(put?.corpo ?? "{}")).toEqual({ nome_exibicao: "FMS Moiporá (FIXTURE)", cor_primaria: "#1a304c" });
    expect(put?.cabecalhos["x-csrf-token"]).toBe(CSRF_FIXTURE);
  });

  test("logo: recusa tipo errado e acima de 256 KB no cliente; PNG vai como corpo binário (PUT)", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/configuracoes?aba=marca");
    await esperarConteudo(page);
    const painel = page.getByRole("tabpanel", { name: "Marca" });
    const arquivo = painel.getByLabel("Arquivo da logo");
    await arquivo.setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from("%PDF-1.7 (FIXTURE)") });
    await expect(painel.getByText("Envie a logo em PNG ou JPEG.")).toBeVisible();
    await arquivo.setInputFiles({ name: "grande.png", mimeType: "image/png", buffer: Buffer.concat([PNG, Buffer.alloc(256 * 1024)]) });
    await expect(painel.getByText("A logo deve ter no máximo 256 KB.")).toBeVisible();
    await arquivo.setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
    await expect(painel.getByRole("img", { name: "Prévia da logo escolhida (logo.png)" })).toBeVisible();
    expect(await painel.getByRole("img", { name: /Prévia da logo/ }).getAttribute("src")).toMatch(/^blob:/);
    await painel.getByRole("button", { name: "Enviar logo" }).click();
    await expect(painel.getByText("Logo enviada")).toBeVisible();
    const envio = requisicoes.find((r) => r.url.pathname === "/api/v1/organizacao/marca/logo");
    expect(envio?.metodo).toBe("PUT");
    expect(envio?.cabecalhos["content-type"]).toBe("application/octet-stream");
    expect(envio?.cabecalhos["x-csrf-token"]).toBe(CSRF_FIXTURE);
    expect(requisicoes.filter((r) => r.metodo === "PUT" && r.url.pathname === "/api/v1/organizacao/marca/logo")).toHaveLength(1);
    // a logo enviada passa a ser exibida pela rota autenticada dos membros (não pelo portal)
    const logo = painel.getByRole("img", { name: "Logo atual da organização" });
    await expect(logo).toHaveAttribute("src", /^\/api\/v1\/organizacao\/marca\/logo\?v=/);
    await expect.poll(() => logo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    expect(requisicoes.some((r) => r.url.pathname.startsWith("/api/v1/publico/"))).toBe(false);
  });

  test("marca: endereço do portal público pelo slug da sessão, com link, também no cabeçalho", async ({ page }) => {
    await simularApi(page);
    await page.goto("/configuracoes?aba=marca");
    await esperarConteudo(page);
    const painel = page.getByRole("tabpanel", { name: "Marca" });
    await expect(painel.getByText(`/portal/${SLUG_FIXTURE}`, { exact: true })).toBeVisible();
    await expect(painel.getByRole("link", { name: /Abrir o portal público/ })).toHaveAttribute("href", `/portal/${SLUG_FIXTURE}`);
    await expect(page.getByRole("link", { name: /Ver portal público/ })).toHaveAttribute("href", `/portal/${SLUG_FIXTURE}`);
    await expect(painel.getByText("Não enviada")).toBeVisible();
    await semProblemasDeLayout(page);
  });

  test("implantação: checklist com contagem e atalhos para as etapas pendentes", async ({ page }) => {
    await simularApi(page);
    await page.goto("/configuracoes?aba=implantacao");
    await esperarConteudo(page);
    const painel = page.getByRole("tabpanel", { name: "Implantação" });
    await expect(painel.getByText("4 de 7 etapas concluídas")).toBeVisible();
    await expect(painel.getByText("Cobertura territorial — pendente")).toBeVisible();
    await expect(painel.getByRole("link", { name: "Definir a marca" })).toHaveAttribute("href", "/configuracoes?aba=marca");
    await expect(painel.getByRole("link", { name: "Assinar alertas" })).toBeVisible();
    await semProblemasDeLayout(page);
  });

  test("exportação: aviso de conteúdo sensível e download do ZIP", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/configuracoes?aba=exportacao");
    await esperarConteudo(page);
    const painel = page.getByRole("tabpanel", { name: "Exportação" });
    await expect(painel.getByText("O pacote contém dados pessoais e documentos privados")).toBeVisible();
    await expect(painel.getByText(/Manifesto com o SHA-256/)).toBeVisible();
    const download = page.waitForEvent("download");
    await painel.getByRole("link", { name: "Baixar exportação (ZIP)" }).click();
    expect((await download).suggestedFilename()).toMatch(/^virtusgov-exportacao-\d{8}\.zip$/);
    expect(requisicoes.some((r) => r.url.pathname === "/api/v1/organizacao/exportacao" && r.metodo === "GET")).toBe(true);
    await semProblemasDeLayout(page);
  });

  test("exportação acima de 200 MB (413): oferece o segundo plano, acompanha até pronta e baixa; 409 e limite diário", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const { requisicoes } = await simularApi(page, { exportacaoGrande: true });
    await page.goto("/configuracoes?aba=exportacao");
    await esperarConteudo(page);
    const painel = page.getByRole("tabpanel", { name: "Exportação" });
    const secao = painel.getByRole("region", { name: "Exportação em segundo plano" });
    // lista atual: pronta (com tamanho, SHA-256 e validade) e expirada (sem botão de baixar)
    const lista = secao.getByRole("list", { name: "Exportações recentes" });
    await expect(lista.getByRole("listitem")).toHaveCount(2);
    const pronta = lista.getByRole("listitem").first();
    await expect(pronta).toContainText("Pronta para baixar");
    await expect(pronta).toContainText("256 MB");
    await expect(pronta).toContainText(SHA_EXPORTACAO.slice(0, 12));
    await expect(pronta).toContainText("Válida até:");
    await expect(lista.getByRole("listitem").nth(1)).toContainText("Expirada");
    await expect(lista.getByRole("listitem").nth(1).getByRole("link")).toHaveCount(0);

    await painel.getByRole("link", { name: "Baixar exportação (ZIP)" }).click();
    await expect(secao.getByText("A exportação passou de 200 MB")).toBeVisible();
    await expect(painel.getByText(/Exportação acima de 200 MB: use a exportação em segundo plano/)).toHaveCount(0);
    await semProblemasDeLayout(page);

    await secao.getByRole("button", { name: "Solicitar exportação em segundo plano" }).click();
    await expect(secao.getByText("Exportação solicitada")).toBeVisible();
    const solicitacao = requisicoes.find((r) => r.metodo === "POST" && r.url.pathname === "/api/v1/organizacao/exportacoes");
    expect(solicitacao?.cabecalhos["x-csrf-token"]).toBe(CSRF_FIXTURE);
    // a lista é relida automaticamente enquanto houver exportação pendente/processando
    await expect(lista.getByRole("listitem")).toHaveCount(3);
    await expect(lista.getByRole("listitem").first()).toContainText("Pronta para baixar", { timeout: 20_000 });
    await expect(lista.getByRole("listitem").first()).toContainText("300 MB");
    const leituras = requisicoes.filter((r) => r.metodo === "GET" && r.url.pathname === "/api/v1/organizacao/exportacoes").length;
    expect(leituras).toBeGreaterThanOrEqual(3);

    const download = page.waitForEvent("download");
    await lista.getByRole("listitem").first().getByRole("link", { name: /Baixar a exportação solicitada em/ }).click();
    expect((await download).suggestedFilename()).toMatch(/^virtusgov-exportacao-\d{8}\.zip$/);
    expect(requisicoes.some((r) => /\/organizacao\/exportacoes\/[^/]+\/arquivo$/.test(r.url.pathname))).toBe(true);

    // nova solicitação enquanto outra ainda está em andamento: 409 explicado
    await secao.getByRole("button", { name: "Solicitar exportação em segundo plano" }).click();
    await expect(lista.getByRole("listitem")).toHaveCount(4);
    await expect(lista.getByRole("listitem").first()).toContainText(/Na fila|Gerando o pacote/);
    await secao.getByRole("button", { name: "Solicitar exportação em segundo plano" }).click();
    await expect(secao.getByText("Já há uma exportação em andamento")).toBeVisible();
    await semProblemasDeLayout(page);
  });

  test("exportação em segundo plano: limite de 3 por dia explicado (429)", async ({ page }) => {
    test.setTimeout(90_000);
    await simularApi(page);
    await page.goto("/configuracoes?aba=exportacao");
    await esperarConteudo(page);
    const secao = page.getByRole("region", { name: "Exportação em segundo plano" });
    const lista = secao.getByRole("list", { name: "Exportações recentes" });
    for (let i = 0; i < 3; i += 1) {
      await secao.getByRole("button", { name: "Solicitar exportação em segundo plano" }).click();
      // a nova solicitação entra no topo da lista; espera ficar pronta antes da próxima
      await expect(lista.getByRole("listitem")).toHaveCount(3 + i);
      await expect(lista.getByRole("listitem").first()).toContainText("Pronta para baixar", { timeout: 20_000 });
    }
    await secao.getByRole("button", { name: "Solicitar exportação em segundo plano" }).click();
    const limite = secao.getByRole("alert").filter({ hasText: "Limite de exportações atingido" });
    await expect(limite).toContainText("até 3 exportações em segundo plano por dia");
    await expect(limite).toContainText("cerca de 120 minutos");
  });

  test("encerramento: zona de perigo, slug errado recusado pelo servidor, pedido sem apagar dados", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/configuracoes?aba=encerramento");
    await esperarConteudo(page);
    const painel = page.getByRole("tabpanel", { name: "Encerramento" });
    await expect(painel.getByRole("heading", { name: /Zona de perigo/ })).toBeVisible();
    await expect(painel.getByText("Nenhum dado é apagado")).toBeVisible();
    await semProblemasDeLayout(page);

    await painel.getByRole("button", { name: "Solicitar encerramento…" }).click();
    await expect(painel.getByText("Digite o identificador (slug) da organização.")).toBeVisible();
    await painel.getByLabel("Identificador (slug) da organização").fill("outra-organizacao");
    await painel.getByLabel(/Entendo que, após a execução/).check();
    await painel.getByRole("button", { name: "Solicitar encerramento…" }).click();
    const dialogo = page.getByRole("dialog", { name: "Confirmar o pedido de encerramento" });
    await expect(dialogo.getByRole("button", { name: "Cancelar" })).toBeFocused();
    await dialogo.getByRole("button", { name: "Confirmar o pedido" }).click();
    await expect(dialogo.getByText("Confirmação incorreta: digite o identificador da organização.")).toBeVisible();
    await dialogo.getByRole("button", { name: "Cancelar" }).click();

    await painel.getByLabel("Identificador (slug) da organização").fill(SLUG_FIXTURE);
    await painel.getByRole("button", { name: "Solicitar encerramento…" }).click();
    await dialogo.getByRole("button", { name: "Confirmar o pedido" }).click();
    await expect(painel.getByText("Encerramento solicitado", { exact: true })).toBeVisible();
    await expect(painel.getByText(/Nada é apagado antes do fim da retenção/)).toBeVisible();
    const pedidos = requisicoes.filter((r) => r.url.pathname === "/api/v1/organizacao/encerramento");
    expect(pedidos.map((r) => JSON.parse(r.corpo ?? "{}"))).toEqual([{ confirmacao: "outra-organizacao" }, { confirmacao: SLUG_FIXTURE }]);
    expect(requisicoes.some((r) => r.metodo === "DELETE")).toBe(false);
  });

  test("permissões: analista vê só o que o backend permite (sem faturas, exportação e encerramento)", async ({ page }) => {
    const { requisicoes } = await simularApi(page, { papel: "analista" });
    await page.goto("/configuracoes?aba=faturas");
    await esperarConteudo(page);
    await expect(page.getByRole("tab")).toHaveText(["Assinatura e uso", "Marca", "Implantação"]);
    await expect(page.getByRole("tab", { name: "Assinatura e uso" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Plano e uso visíveis só para a administração da organização")).toBeVisible();
    await page.getByRole("tab", { name: "Marca" }).click();
    await expect(page.getByText("Somente o administrador da organização altera a marca")).toBeVisible();
    await expect(page.getByLabel("Arquivo da logo")).toHaveCount(0);
    expect(requisicoes.some((r) => r.url.pathname === "/api/v1/organizacao/faturas")).toBe(false);
    await semProblemasDeLayout(page);
  });
});

test.describe("Configurações da organização (API real)", () => {
  exigirCredenciais();

  test("abas reais somente leitura (nenhuma ação de encerramento é enviada)", async ({ page }) => {
    const enviados: string[] = [];
    page.on("request", (r) => {
      if (r.method() !== "GET" && r.url().includes("/api/v1/organizacao/")) enviados.push(`${r.method()} ${r.url()}`);
    });
    await page.goto("/configuracoes");
    await esperarConteudo(page);
    await semProblemasDeLayout(page);
    for (const aba of await page.getByRole("tab").allInnerTexts()) {
      await page.getByRole("tab", { name: aba.trim() }).click();
      await esperarConteudo(page);
      expect(await violacoesGraves(page), aba).toEqual([]);
      expect(await excessoHorizontal(page), aba).toBeLessThanOrEqual(0);
    }
    expect(enviados).toEqual([]);
  });
});
