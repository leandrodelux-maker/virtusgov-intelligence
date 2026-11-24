import { expect, test, type Page } from "@playwright/test";

import {
  contagensPorStatus,
  fontesOperacao,
  indicadoresOperacao,
  numeroOuNulo,
  sugerirSlug,
  validarMotivo,
  validarPlano,
  validarSlug,
  type BrutosPlano,
} from "../src/lib/regras-saas";

import { abrirNavegacao, esperarConteudo, excessoHorizontal, exigirCredenciais, violacoesGraves } from "./apoio";
import { CSRF_FIXTURE, simularApi } from "./simulada";
import { FATURA_ABERTA, SOLICITACAO_PENDENTE } from "./simulada-saas";

async function semProblemasDeLayout(page: Page) {
  expect(await violacoesGraves(page)).toEqual([]);
  expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
}

const PLANO: BrutosPlano = {
  codigo: "municipal",
  nome: "Municipal",
  descricao: "",
  max_membros: "30",
  max_dossies: "200",
  max_armazenamento_mb: "10240",
  max_assinaturas_alerta: "200",
  max_orcamento_ia_usd: "300,00",
  preco_mensal_brl: "",
  ativo: true,
};

test.describe("Administração SaaS: regras do cliente (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  test("identificador sugerido e validado; motivo obrigatório", () => {
    expect(sugerirSlug("Fundo Municipal de Saúde de Moiporá")).toBe("fundo-municipal-de-saude-de-moipora");
    expect(sugerirSlug("  Câmara -- Municipal!  ")).toBe("camara-municipal");
    expect(validarSlug("fms-moipora")).toBeUndefined();
    expect(validarSlug("FMS_Moipora")).toMatch(/minúsculas/);
    expect(validarMotivo("ok")).toMatch(/motivo/);
    expect(validarMotivo("Inadimplência confirmada (FIXTURE)")).toBeUndefined();
  });

  test("plano: faixas do contrato, orçamento USD e preço BRL exatos (vazio = contrato)", () => {
    expect(validarPlano(PLANO).dados).toEqual({
      codigo: "municipal",
      nome: "Municipal",
      descricao: null,
      max_membros: 30,
      max_dossies: 200,
      max_armazenamento_mb: 10240,
      max_assinaturas_alerta: 200,
      max_orcamento_ia_usd: "300.00",
      preco_mensal_brl: null,
      ativo: true,
    });
    expect(validarPlano({ ...PLANO, preco_mensal_brl: "1.500,00" }).dados?.preco_mensal_brl).toBe("1500.00");
    const erros = validarPlano({ ...PLANO, codigo: "1x", max_membros: "0", max_dossies: "1,5", max_orcamento_ia_usd: "100.000,01" }).erros;
    expect(Object.keys(erros).sort()).toEqual(["codigo", "max_dossies", "max_membros", "max_orcamento_ia_usd"]);
  });

  test("métricas de operação: limites sugeridos, ausência ≠ zero", () => {
    const indicadores = indicadoresOperacao(
      { fila_mais_antiga_segundos: 1801, leases_vencidos: 0, dead_letters_7d: 1, alertas: { falhou: 2, enviado: 9 } },
      { p95_ms: null },
      { p95_ms: "> 1500 em rotas de consulta" },
    );
    expect(indicadores.filter((i) => i.acimaDoSugerido).map((i) => i.chave)).toEqual([
      "fila_mais_antiga_segundos",
      "dead_letters_7d",
      "alertas.falhou",
    ]);
    expect(indicadores.find((i) => i.chave === "p95_ms")).toMatchObject({ valor: null, acimaDoSugerido: false, limite: "> 1500 em rotas de consulta" });
    expect(fontesOperacao([{ codigo: "pncp.consulta", ultima_ok: null, ultima_falha: null, falhas_24h: 3 }])[0]?.acimaDoSugerido).toBe(true);
    expect(contagensPorStatus({ queued: 2, done: "120", x: "abc" })).toEqual([
      ["done", 120],
      ["queued", 2],
    ]);
    expect(numeroOuNulo(undefined)).toBeNull();
  });
});

test.describe("Administração SaaS — acesso (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("quem não é administrador da plataforma não vê o item, a paleta nem os dados", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/painel");
    const navegacao = await abrirNavegacao(page);
    await expect(navegacao.getByText("Administração SaaS")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.goto("/administracao");
    await esperarConteudo(page);
    await expect(page.getByText("Acesso restrito à administração da plataforma")).toBeVisible();
    expect(requisicoes.some((r) => r.url.pathname.startsWith("/api/v1/admin/"))).toBe(false);
    await page.keyboard.press("Control+k");
    const paleta = page.getByRole("dialog", { name: "Busca global" });
    await page.keyboard.type("Administração");
    await expect(paleta.getByRole("option", { name: /Administração SaaS/ })).toHaveCount(0);
  });
});

test.describe("Administração SaaS (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("organizações com plano, uso e marcas de excesso/encerramento; item visível na navegação", async ({ page }) => {
    await simularApi(page, { adminPlataforma: true });
    await page.goto("/administracao");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Administração SaaS");
    const tabela = page.getByRole("table");
    const fixture = tabela.getByRole("row", { name: /Organização FIXTURE \(simulada\)/ });
    await expect(fixture).toContainText("Piloto (FIXTURE)");
    await expect(fixture).toContainText("21/20 dossiês");
    await expect(fixture).toContainText("Acima do limite: 1");
    await expect(tabela.getByRole("row", { name: /Câmara FIXTURE/ })).toContainText("Suspensa");
    await expect(tabela.getByRole("row", { name: /Fundo FIXTURE/ })).toContainText("Encerramento solicitado");
    await semProblemasDeLayout(page);
    const navegacao = await abrirNavegacao(page);
    await expect(navegacao.getByRole("link", { name: "Administração SaaS" })).toHaveAttribute("aria-current", "page");
  });

  test("mudar plano exige motivo e confirmação; a gaveta continua aberta após a confirmação", async ({ page }) => {
    const { requisicoes } = await simularApi(page, { adminPlataforma: true });
    await page.goto("/administracao");
    await esperarConteudo(page);
    await page.getByRole("button", { name: "Gerenciar Organização FIXTURE (simulada)" }).click();
    const gaveta = page.getByRole("dialog", { name: "Organização FIXTURE (simulada)" });
    await expect(gaveta.getByText("Uso acima do limite do plano")).toBeVisible();
    await gaveta.getByLabel("Novo plano").selectOption("municipal");
    await gaveta.getByRole("button", { name: "Revisar mudança…" }).click();
    await expect(gaveta.getByText(/Informe o motivo/)).toBeVisible();
    await gaveta.getByLabel("Motivo (obrigatório)").first().fill("Ampliação contratada (FIXTURE)");
    await gaveta.getByRole("button", { name: "Revisar mudança…" }).click();
    const confirmar = page.getByRole("dialog", { name: "Confirmar mudança de plano" });
    await expect(confirmar).toContainText("De Piloto (FIXTURE) para Municipal (FIXTURE)");
    await confirmar.getByRole("button", { name: "Confirmar mudança" }).click();
    await expect(confirmar).toBeHidden();
    await expect(gaveta).toBeVisible();
    await expect(gaveta.getByText("Plano alterado")).toBeVisible();
    const put = requisicoes.find((r) => r.url.pathname.endsWith("/plano") && r.metodo === "PUT");
    expect(JSON.parse(put?.corpo ?? "{}")).toEqual({ plano: "municipal", motivo: "Ampliação contratada (FIXTURE)", situacao_cobranca: null });
    expect(put?.cabecalhos["x-csrf-token"]).toBe(CSRF_FIXTURE);
    await semProblemasDeLayout(page);
  });

  test("suspender com motivo (ação de perigo) e reativar", async ({ page }) => {
    const { requisicoes } = await simularApi(page, { adminPlataforma: true });
    await page.goto("/administracao");
    await esperarConteudo(page);
    await page.getByRole("button", { name: "Gerenciar Organização FIXTURE (simulada)" }).click();
    const gaveta = page.getByRole("dialog", { name: "Organização FIXTURE (simulada)" });
    await gaveta.getByRole("button", { name: "Suspender…" }).click();
    const dialogo = page.getByRole("dialog", { name: "Suspender organização" });
    await dialogo.getByRole("button", { name: "Suspender" }).click();
    await expect(dialogo.getByText(/Informe o motivo/)).toBeVisible();
    await dialogo.getByLabel("Motivo (obrigatório)").fill("Inadimplência confirmada (FIXTURE)");
    await dialogo.getByRole("button", { name: "Suspender" }).click();
    await expect(dialogo).toBeHidden();
    await expect(gaveta.getByRole("button", { name: "Reativar…" })).toBeVisible();
    expect(JSON.parse(requisicoes.find((r) => r.url.pathname.endsWith("/status"))?.corpo ?? "{}")).toEqual({
      status: "suspensa",
      motivo: "Inadimplência confirmada (FIXTURE)",
    });
  });

  test("fatura manual em BRL: lançar com confirmação e registrar pagamento; baixa por identificador", async ({ page }) => {
    const { requisicoes } = await simularApi(page, { adminPlataforma: true });
    await page.goto("/administracao");
    await esperarConteudo(page);
    await page.getByRole("button", { name: "Gerenciar Organização FIXTURE (simulada)" }).click();
    const gaveta = page.getByRole("dialog", { name: "Organização FIXTURE (simulada)" });
    await gaveta.getByLabel("Mês de referência").fill("2026-11");
    await gaveta.getByLabel("Valor (R$)").fill("1.500,00");
    await gaveta.getByLabel("Vencimento").fill("2026-12-10");
    await gaveta.getByRole("button", { name: "Revisar lançamento…" }).click();
    const confirmar = page.getByRole("dialog", { name: "Confirmar lançamento de fatura" });
    await expect(confirmar).toContainText("R$ 1.500,00 (reais), referente a 11/2026, com vencimento em 10/12/2026");
    await confirmar.getByRole("button", { name: "Lançar fatura" }).click();
    await expect(confirmar).toBeHidden();
    const lancamento = requisicoes.find((r) => /\/faturas$/.test(r.url.pathname) && r.metodo === "POST");
    expect(JSON.parse(lancamento?.corpo ?? "{}")).toEqual({
      mes_referencia: "2026-11-01",
      valor_brl: "1500.00",
      vencimento: "2026-12-10",
      observacao: null,
    });
    await gaveta.getByRole("button", { name: "Registrar pagamento da fatura de 11/2026" }).click();
    const baixa = page.getByRole("dialog", { name: "Registrar pagamento" });
    await baixa.getByLabel("Referência do pagamento (opcional)").fill("OB-E2E-FIXTURE");
    await baixa.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(baixa).toBeHidden();
    await expect(gaveta.getByText("Paga", { exact: true })).toBeVisible();

    await gaveta.getByLabel("Baixar fatura existente pelo identificador").fill(FATURA_ABERTA);
    await gaveta.getByRole("button", { name: "Cancelar fatura…" }).click();
    const cancelar = page.getByRole("dialog", { name: "Cancelar fatura" });
    await cancelar.getByRole("button", { name: "Cancelar a fatura" }).click();
    await expect(cancelar).toBeHidden();
    const patches = requisicoes.filter((r) => r.metodo === "PATCH").map((r) => JSON.parse(r.corpo ?? "{}"));
    expect(patches).toEqual([
      { status: "paga", referencia_pagamento: "OB-E2E-FIXTURE" },
      { status: "cancelada", referencia_pagamento: null },
    ]);
  });

  test("executar encerramento solicitado exige digitar o identificador; nada é apagado", async ({ page }) => {
    const { requisicoes } = await simularApi(page, { adminPlataforma: true });
    await page.goto("/administracao");
    await esperarConteudo(page);
    await page.getByRole("button", { name: "Gerenciar Fundo FIXTURE (encerramento solicitado)" }).click();
    const gaveta = page.getByRole("dialog", { name: "Fundo FIXTURE (encerramento solicitado)" });
    await expect(gaveta.getByText("Encerramento solicitado", { exact: true }).first()).toBeVisible();
    await gaveta.getByRole("button", { name: "Executar encerramento solicitado…" }).click();
    const dialogo = page.getByRole("dialog", { name: "Executar encerramento" });
    await dialogo.getByLabel(/Para confirmar, digite o identificador/).fill("fundo");
    await dialogo.getByRole("button", { name: "Encerrar a organização" }).click();
    await expect(dialogo.getByText("Digite exatamente “fundo-fixture”.")).toBeVisible();
    expect(requisicoes.some((r) => r.url.pathname.endsWith("/encerramento"))).toBe(false);
    await dialogo.getByLabel(/Para confirmar, digite o identificador/).fill("fundo-fixture");
    await dialogo.getByRole("button", { name: "Encerrar a organização" }).click();
    await expect(gaveta.getByText("Encerramento executado")).toBeVisible();
    await expect(gaveta.getByText(/Dados mantidos até a data de expurgo/)).toBeVisible();
    expect(requisicoes.some((r) => r.metodo === "DELETE")).toBe(false);
  });

  test("solicitações: aprovar com identificador e plano (confirmação) e filtro", async ({ page }) => {
    const { requisicoes } = await simularApi(page, { adminPlataforma: true });
    await page.goto("/administracao?aba=solicitacoes");
    await esperarConteudo(page);
    const cartao = page.getByRole("article", { name: "Prefeitura Sintética de Teste (FIXTURE)" });
    await expect(cartao).toContainText("99.999.999/0001-91");
    await expect(cartao).toContainText("contato@example.invalid");
    await semProblemasDeLayout(page);
    await cartao.getByRole("button", { name: /^Aprovar a solicitação/ }).click();
    const dialogo = page.getByRole("dialog", { name: "Aprovar solicitação de acesso" });
    await expect(dialogo.getByLabel("Identificador (slug) da nova organização")).toHaveValue("prefeitura-sintetica-de-teste-fixture");
    await expect(dialogo.getByLabel("Plano inicial")).toHaveValue("piloto");
    await dialogo.getByLabel("Identificador (slug) da nova organização").fill("Pref Teste");
    await dialogo.getByRole("button", { name: "Aprovar e criar organização" }).click();
    await expect(dialogo.getByText(/letras minúsculas sem acento/)).toBeVisible();
    await dialogo.getByLabel("Identificador (slug) da nova organização").fill("pref-sintetica-fixture");
    await dialogo.getByRole("button", { name: "Aprovar e criar organização" }).click();
    await expect(page.getByText(/aprovada: organização criada com o identificador pref-sintetica-fixture/)).toBeVisible();
    const decisao = requisicoes.find((r) => r.url.pathname.endsWith(`/${SOLICITACAO_PENDENTE}/decisao`));
    expect(JSON.parse(decisao?.corpo ?? "{}")).toEqual({ decisao: "aprovar", nota: null, slug: "pref-sintetica-fixture", plano: "piloto" });
    await expect(page.getByText("Nenhuma solicitação pendente")).toBeVisible();
    await page.getByLabel("Exibir").selectOption("todas");
    await expect(page.getByRole("article", { name: "Prefeitura Sintética de Teste (FIXTURE)" })).toContainText("Aprovada");
  });

  test("solicitações: rejeitar com nota", async ({ page }) => {
    const { requisicoes } = await simularApi(page, { adminPlataforma: true });
    await page.goto("/administracao?aba=solicitacoes");
    await esperarConteudo(page);
    await page.getByRole("button", { name: /^Rejeitar a solicitação/ }).click();
    const dialogo = page.getByRole("dialog", { name: "Rejeitar solicitação de acesso" });
    await dialogo.getByLabel("Nota da decisão (opcional)").fill("Fora do escopo do piloto (FIXTURE).");
    await dialogo.getByRole("button", { name: "Rejeitar" }).click();
    await expect(page.getByText(/Solicitação de “Prefeitura Sintética de Teste \(FIXTURE\)” rejeitada/)).toBeVisible();
    expect(JSON.parse(requisicoes.find((r) => r.url.pathname.endsWith("/decisao"))?.corpo ?? "{}")).toEqual({
      decisao: "rejeitar",
      nota: "Fora do escopo do piloto (FIXTURE).",
      slug: null,
      plano: "piloto",
    });
  });

  test("planos: tabela com BRL e US$; edição exige ciência do efeito sobre as organizações", async ({ page }) => {
    const { requisicoes } = await simularApi(page, { adminPlataforma: true });
    await page.goto("/administracao?aba=planos");
    await esperarConteudo(page);
    const linha = page.getByRole("row", { name: /Municipal \(FIXTURE\)/ });
    await expect(linha).toContainText("R$ 1.500,00");
    await expect(linha).toContainText("US$ 300,00");
    await expect(page.getByRole("row", { name: /Piloto \(FIXTURE\)/ })).toContainText("Em contrato");
    await semProblemasDeLayout(page);
    await page.getByRole("button", { name: "Editar o plano Municipal (FIXTURE)" }).click();
    const gaveta = page.getByRole("dialog", { name: "Editar plano “Municipal (FIXTURE)”" });
    await expect(gaveta.getByLabel("Código")).toHaveAttribute("readonly", "");
    await gaveta.getByLabel("Máximo de membros").fill("40");
    await gaveta.getByRole("button", { name: "Salvar plano" }).click();
    await expect(gaveta.getByText("Confirme que entendeu o efeito sobre as organizações do plano.")).toBeVisible();
    await gaveta.getByLabel(/Entendo que os novos limites valem imediatamente/).check();
    await gaveta.getByRole("button", { name: "Salvar plano" }).click();
    await expect(page.getByText("Plano “Municipal (FIXTURE)” (municipal) salvo.")).toBeVisible();
    const put = requisicoes.find((r) => r.url.pathname === "/api/v1/admin/planos/municipal");
    expect(JSON.parse(put?.corpo ?? "{}")).toMatchObject({ codigo: "municipal", max_membros: 40, max_orcamento_ia_usd: "300.00", preco_mensal_brl: "1500.00" });
  });

  test("operação: indicadores com limites sugeridos pela API e fontes acima do sugerido", async ({ page }) => {
    await simularApi(page, { adminPlataforma: true });
    await page.goto("/administracao?aba=operacao");
    await esperarConteudo(page);
    await expect(page.getByText("1 indicador(es) acima do limite sugerido — veja os destaques abaixo.")).toBeVisible();
    const deadLetters = page.getByRole("listitem").filter({ hasText: "Dead letters nos últimos 7 dias" });
    await expect(deadLetters).toContainText("Acima do limite sugerido");
    await expect(deadLetters).toContainText("Sugestão: > 0 exige análise do último erro do job");
    await expect(page.getByRole("row", { name: /pncp\.consulta/ })).toContainText("3 — acima do sugerido");
    await expect(page.getByText(/US\$\s12,50/)).toBeVisible();
    await expect(page.getByText(/Gerado em/)).toBeVisible();
    await semProblemasDeLayout(page);
  });
});

test.describe("Administração SaaS (API real)", () => {
  exigirCredenciais();

  test("somente leitura: área restrita ou abas reais sem nenhuma ação enviada", async ({ page }) => {
    const sessao = (await (await page.request.get("/api/v1/sessao")).json()) as { usuario?: { admin_plataforma?: boolean } };
    const escritas: string[] = [];
    page.on("request", (r) => {
      if (r.method() !== "GET" && r.url().includes("/api/v1/admin/")) escritas.push(`${r.method()} ${r.url()}`);
    });
    await page.goto("/administracao");
    await esperarConteudo(page);
    if (!sessao.usuario?.admin_plataforma) {
      await expect(page.getByText("Acesso restrito à administração da plataforma")).toBeVisible();
    } else {
      for (const aba of ["Organizações", "Solicitações de acesso", "Planos", "Operação"]) {
        await page.getByRole("tab", { name: aba }).click();
        await esperarConteudo(page);
        expect(await violacoesGraves(page), aba).toEqual([]);
        expect(await excessoHorizontal(page), aba).toBeLessThanOrEqual(0);
      }
    }
    expect(escritas).toEqual([]);
  });
});
