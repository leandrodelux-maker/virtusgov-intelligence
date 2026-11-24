import { expect, test, type Page } from "@playwright/test";

import { formatarUsd } from "../src/lib/formatacao";
import {
  decimalParaCampo,
  descreverOrigemCitacao,
  rotuloClassificacao,
  situacaoPolitica,
  urlSegura,
  validarConfiguracaoIA,
  validarNotaRevisao,
  validarPergunta,
} from "../src/lib/regras-ia";
import { compararDecimais, percentualDecimal } from "../src/lib/valores";

import { esperarConteudo, excessoHorizontal, exigirCredenciais, violacoesGraves } from "./apoio";
import { CSRF_FIXTURE, simularApi } from "./simulada";
import {
  AVISO_IA,
  DOSSIE_FIXTURE,
  PERGUNTA_LIMITE,
  POLITICA_VERSAO,
  ROTULOS_CLASSIFICACAO,
  URL_CITACAO_INSEGURA,
} from "./simulada-saas";

async function semProblemasDeLayout(page: Page) {
  expect(await violacoesGraves(page)).toEqual([]);
  expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
}

test.describe("Assistente IA: regras do cliente (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  test("pergunta (3 a 2000 caracteres) e nota de revisão obrigatória", () => {
    expect(validarPergunta("   ")).toEqual({ ok: false, erro: "Escreva a sua pergunta." });
    expect(validarPergunta("ab").ok).toBe(false);
    expect(validarPergunta("x".repeat(2001)).ok).toBe(false);
    expect(validarPergunta("  O plano está aprovado?  ")).toEqual({ ok: true, valor: "O plano está aprovado?" });
    expect(validarNotaRevisao("ok").ok).toBe(false);
    expect(validarNotaRevisao(" Conferido com a portaria. ")).toEqual({ ok: true, valor: "Conferido com a portaria." });
  });

  test("configuração: aceite obrigatório para habilitar; orçamento USD exato e limite do plano", () => {
    expect(validarConfiguracaoIA({ habilitada: true, aceite: false, orcamento: "50,00" }).erros.aceite).toMatch(/aceite a política/);
    expect(validarConfiguracaoIA({ habilitada: true, aceite: true, orcamento: "50,00" }).dados).toEqual({
      habilitada: true,
      aceite_politica: true,
      orcamento_mensal_usd: "50.00",
    });
    // desabilitar não exige aceite; zero é aceito (mantém o modo extrativo)
    expect(validarConfiguracaoIA({ habilitada: false, aceite: false, orcamento: "0" }).dados?.orcamento_mensal_usd).toBe("0.00");
    expect(validarConfiguracaoIA({ habilitada: false, aceite: false, orcamento: "50.5" }).erros.orcamento).toMatch(/vírgula/);
    expect(validarConfiguracaoIA({ habilitada: false, aceite: false, orcamento: "100.000,01" }).erros.orcamento).toMatch(/100\.000,00/);
    expect(validarConfiguracaoIA({ habilitada: true, aceite: true, orcamento: "150,00" }, "100.00").erros.orcamento).toMatch(
      /limite de orçamento de IA do plano \(US\$\s100,00\)/,
    );
    expect(decimalParaCampo("50.00")).toBe("50,00");
  });

  test("decimais exatos (sem float) e dólar com moeda explícita", () => {
    expect(compararDecimais("0.1", "0.10")).toBe(0);
    expect(compararDecimais("12.50", "50.00")).toBe(-1);
    expect(compararDecimais("100000.01", "100000.00")).toBe(1);
    expect(compararDecimais("abc", "1")).toBeNull();
    expect(percentualDecimal("12.50", "50.00")).toBe(25);
    expect(percentualDecimal(21, 20)).toBe(105);
    expect(percentualDecimal("1", "0")).toBeNull();
    expect(formatarUsd("50.00")).toMatch(/^US\$\s50,00$/);
    expect(formatarUsd("0.019350")).toMatch(/^US\$\s0,01935$/);
    expect(formatarUsd(null)).toBe("Não informado");
  });

  test("citações: só links http(s); origem com versão e página; rótulos da política", () => {
    expect(urlSegura(URL_CITACAO_INSEGURA)).toBeNull();
    expect(urlSegura("data:text/html,<b>x</b>")).toBeNull();
    expect(urlSegura("/relativo")).toBeNull();
    expect(urlSegura("https://example.invalid/fonte")).toBe("https://example.invalid/fonte");
    expect(descreverOrigemCitacao({ tipo: "documento", versao: 2, pagina: 3 })).toBe("Documento · versão 2 · página 3");
    expect(descreverOrigemCitacao({ tipo: "dado_oficial" })).toBe("Dado oficial");
    expect(rotuloClassificacao("requer_revisao_juridica", ROTULOS_CLASSIFICACAO)).toBe("Requer revisão jurídica/contábil");
    // sem a política carregada, mostra o código — nunca um texto inventado
    expect(rotuloClassificacao("confirmado", undefined)).toBe("confirmado");
    expect(situacaoPolitica({ politica_versao: null, politica_atual: POLITICA_VERSAO })).toBe("nao_aceita");
    expect(situacaoPolitica({ politica_versao: "2026-01-01", politica_atual: POLITICA_VERSAO })).toBe("desatualizada");
    expect(situacaoPolitica({ politica_versao: POLITICA_VERSAO, politica_atual: POLITICA_VERSAO })).toBe("vigente");
  });
});

test.describe("Assistente IA (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("IA desabilitada: orientação ao administrador, que chega à política pela própria tela", async ({ page }) => {
    await simularApi(page, { ia: { habilitada: false, politica_versao: null } });
    await page.goto("/assistente");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Assistente IA documental");
    await expect(page.getByText("A IA não autoriza despesas", { exact: true })).toBeVisible();
    await expect(page.getByText("Assistente IA desabilitado nesta organização")).toBeVisible();
    await expect(page.getByLabel("Sua pergunta")).toHaveCount(0);
    await semProblemasDeLayout(page);
    await page.getByRole("button", { name: "Abrir política e configuração" }).click();
    await expect(page).toHaveURL(/aba=configuracao/);
    await expect(page.getByRole("tab", { name: /Política e configuração/ })).toHaveAttribute("aria-selected", "true");
  });

  test("IA desabilitada para quem não configura: pede o administrador, sem atalho", async ({ page }) => {
    await simularApi(page, { papel: "analista", ia: { habilitada: false } });
    await page.goto("/assistente");
    await esperarConteudo(page);
    await expect(page.getByText("Fale com o administrador da sua organização.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Abrir política e configuração" })).toHaveCount(0);
  });

  test("habilitar exige aceite da política; orçamento em US$ dentro do plano; PUT com CSRF", async ({ page }) => {
    const { requisicoes } = await simularApi(page, { ia: { habilitada: false, politica_versao: null } });
    await page.goto("/assistente?aba=configuracao");
    await esperarConteudo(page);
    const painel = page.getByRole("tabpanel", { name: /Política e configuração/ });
    await expect(painel.getByRole("heading", { name: `Política de uso (versão ${POLITICA_VERSAO})` })).toBeVisible();
    await expect(painel.getByText(/A IA não autoriza despesas, não aprova planos/)).toBeVisible();
    await expect(painel.getByText("Requer revisão jurídica/contábil")).toBeVisible();
    await expect(painel.getByText("Política ainda não aceita pela organização")).toBeVisible();
    await expect(painel.getByText(/US\$\s12,50 de US\$\s50,00/)).toBeVisible();
    await expect(painel.getByText("(25%)")).toBeVisible();
    await semProblemasDeLayout(page);

    await painel.getByLabel("Habilitar o assistente IA nesta organização").check();
    await painel.getByRole("button", { name: "Salvar configuração" }).click();
    await expect(painel.getByText("Para habilitar o assistente, leia e aceite a política de uso vigente.")).toBeVisible();
    await expect(painel.getByLabel(/Li e aceito a política de uso/)).toBeFocused();

    await painel.getByLabel(/Li e aceito a política de uso/).check();
    await painel.getByLabel(/Orçamento mensal/).fill("150,00");
    await painel.getByRole("button", { name: "Salvar configuração" }).click();
    await expect(painel.getByText(/Acima do limite de orçamento de IA do plano \(US\$\s100,00\)/)).toBeVisible();
    expect(requisicoes.some((r) => r.metodo === "PUT")).toBe(false);

    await painel.getByLabel(/Orçamento mensal/).fill("40,00");
    await painel.getByRole("button", { name: "Salvar configuração" }).click();
    await expect(painel.getByText("Configuração salva")).toBeVisible();
    await expect(painel.getByText(/Assistente habilitado; orçamento mensal de US\$\s40,00/)).toBeVisible();
    await expect(painel.getByText("Política vigente aceita")).toBeVisible();
    const put = requisicoes.find((r) => r.metodo === "PUT" && r.url.pathname === "/api/v1/ia/configuracao");
    expect(JSON.parse(put?.corpo ?? "{}")).toEqual({ habilitada: true, aceite_politica: true, orcamento_mensal_usd: "40.00" });
    expect(put?.cabecalhos["x-csrf-token"]).toBe(CSRF_FIXTURE);
  });

  test("pergunta com dossiê (modo extrativo): aviso fixo, verificações, citações, lacunas e alertas", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/assistente");
    await esperarConteudo(page);
    await expect(page.getByText(/não usa modelo de linguagem/)).toBeVisible();

    await page.getByRole("button", { name: "Perguntar ao assistente" }).click();
    await expect(page.getByText("Escreva a sua pergunta.")).toBeVisible();
    expect(requisicoes.some((r) => r.url.pathname === "/api/v1/ia/perguntas" && r.metodo === "POST")).toBe(false);

    await page.getByLabel("Dossiê (opcional)").selectOption(DOSSIE_FIXTURE);
    await page.getByLabel("Sua pergunta").fill("Posso pagar material de consumo com este recurso?");
    await page.getByRole("button", { name: "Perguntar ao assistente" }).click();
    const resposta = page.getByRole("region", { name: "Resposta" });
    await expect(resposta.getByText("Revisão humana obrigatória", { exact: true })).toBeVisible();
    await expect(resposta.getByText(AVISO_IA)).toBeVisible();
    const post = requisicoes.find((r) => r.url.pathname === "/api/v1/ia/perguntas" && r.metodo === "POST");
    expect(JSON.parse(post?.corpo ?? "{}")).toEqual({
      pergunta: "Posso pagar material de consumo com este recurso?",
      dossie_id: DOSSIE_FIXTURE,
    });

    await expect(resposta.getByText("Alertas de segurança")).toBeVisible();
    await expect(resposta.getByText(/contém instruções ao assistente; foram ignoradas/)).toBeVisible();
    const verificacoes = resposta.getByRole("region", { name: "Verificações do sistema" });
    await expect(verificacoes.getByText("Pendente (evidência necessária ausente)")).toBeVisible();
    await expect(verificacoes.getByText("Requer revisão jurídica/contábil")).toBeVisible();
    await expect(verificacoes.getByText("Calculado pelo sistema").first()).toBeVisible();
    const afirmacoes = resposta.getByRole("region", { name: "Afirmações com fontes" });
    await expect(afirmacoes.getByText("Confirmado por fonte citada")).toBeVisible();
    await expect(afirmacoes.getByText("Documento · versão 2 · página 3")).toBeVisible();
    await expect(afirmacoes.getByText(/Fica habilitado o custeio/)).toBeVisible();
    await expect(afirmacoes.getByRole("link", { name: /Abrir a fonte \(F2\)/ })).toHaveAttribute(
      "href",
      "https://example.invalid/fonte-oficial",
    );
    // link não http(s) vindo da fonte não vira <a>
    await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
    await expect(afirmacoes.getByText(/Trecho de fonte cujo link não é http/)).toBeVisible();
    await expect(resposta.getByText(/Documento de aprovação do plano de trabalho ausente/)).toBeVisible();
    await expect(resposta.getByText(/nenhum dado foi enviado a provedor externo e não houve custo/)).toBeVisible();
    await expect(resposta.getByRole("link", { name: "Dossiê: Custeio da atenção primária (FIXTURE)" })).toBeVisible();
    // a interface nunca afirma autorização de despesa
    await expect(page.getByRole("main")).not.toContainText(/despesa (está )?(autorizada|liberada|permitida)/i);
    await semProblemasDeLayout(page);
  });

  test("modo provedor: provedor, modelo, tokens e custo em US$", async ({ page }) => {
    await simularApi(page, { ia: { modo: "provedor" } });
    await page.goto("/assistente");
    await esperarConteudo(page);
    await expect(page.getByText(/Provedor configurado no servidor: Anthropic/)).toBeVisible();
    await page.getByLabel("Sua pergunta").fill("Quais documentos sustentam o dossiê?");
    await page.getByRole("button", { name: "Perguntar ao assistente" }).click();
    const uso = page.getByRole("region", { name: "Uso e custo" });
    await expect(uso.getByText("1.834")).toBeVisible();
    await expect(uso.getByText(/^US\$\s0,01935$/)).toBeVisible();
    await expect(uso.getByText(/claude-opus-5-5/)).toBeVisible();
  });

  test("limite de perguntas (429): mensagem com a regra e o tempo de espera", async ({ page }) => {
    await simularApi(page);
    await page.goto("/assistente");
    await esperarConteudo(page);
    await page.getByLabel("Sua pergunta").fill(PERGUNTA_LIMITE);
    await page.getByRole("button", { name: "Perguntar ao assistente" }).click();
    const alerta = page.getByRole("alert").filter({ hasText: "Limite de perguntas atingido" });
    await expect(alerta).toContainText("30 perguntas por hora");
    await expect(alerta).toContainText("cerca de 60 minutos");
  });

  test("histórico: ver resposta e registrar revisão com nota obrigatória", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/assistente?aba=historico");
    await esperarConteudo(page);
    const painel = page.getByRole("tabpanel", { name: /Histórico e revisão/ });
    const item = painel.getByRole("article", { name: "O plano de trabalho do dossiê FIXTURE está aprovado?" });
    await expect(item.getByText("Revisão humana pendente")).toBeVisible();
    await expect(painel.getByText(/Você vê as perguntas de toda a organização/)).toBeVisible();
    await semProblemasDeLayout(page);

    await item.getByRole("button", { name: /^Ver resposta/ }).click();
    const gaveta = page.getByRole("dialog", { name: "Resposta do assistente" });
    await expect(gaveta.getByText(AVISO_IA)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(gaveta).toBeHidden();

    await item.getByRole("button", { name: /^Registrar revisão/ }).click();
    const dialogo = page.getByRole("dialog", { name: "Registrar revisão humana" });
    await expect(dialogo.getByLabel("Nota da revisão (obrigatória)")).toBeFocused();
    await dialogo.getByRole("button", { name: "Registrar revisão" }).click();
    await expect(dialogo.getByText(/Descreva a revisão/)).toBeVisible();
    await dialogo.getByLabel("Nota da revisão (obrigatória)").fill("Conferido com a portaria e o dossiê (FIXTURE).");
    await dialogo.getByRole("button", { name: "Registrar revisão" }).click();
    await expect(dialogo).toBeHidden();
    await expect(painel.getByText("Revisão registrada")).toBeVisible();
    await expect(item.getByText("Revisada por pessoa")).toBeVisible();
    await expect(item.getByText("Conferido com a portaria e o dossiê (FIXTURE).")).toBeVisible();
    const post = requisicoes.find((r) => /\/revisao$/.test(r.url.pathname));
    expect(JSON.parse(post?.corpo ?? "{}")).toEqual({ nota: "Conferido com a portaria e o dossiê (FIXTURE)." });
  });

  test("quem não revisa não vê “Registrar revisão”; leitor não pergunta", async ({ page }) => {
    await simularApi(page, { papel: "analista" });
    await page.goto("/assistente?aba=historico");
    await esperarConteudo(page);
    await expect(page.getByText(/Você vê as suas perguntas/)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Registrar revisão/ })).toHaveCount(0);

    await page.unrouteAll({ behavior: "ignoreErrors" });
    await simularApi(page, { papel: "leitor" });
    await page.goto("/assistente");
    await esperarConteudo(page);
    await expect(page.getByText("Seu papel permite consultar o histórico, mas não fazer perguntas ao assistente.")).toBeVisible();
    await expect(page.getByLabel("Sua pergunta")).toHaveCount(0);
  });

  test("indexar documentos pendentes mostra o resultado por categoria", async ({ page }) => {
    await simularApi(page);
    await page.goto("/assistente?aba=configuracao");
    await esperarConteudo(page);
    await page.getByRole("button", { name: "Indexar documentos pendentes" }).click();
    const resultado = page.getByRole("status").filter({ hasText: "Indexação concluída" });
    await expect(resultado).toContainText("Indexadas");
    await expect(resultado).toContainText("Não suportadas");
  });
});

test.describe("Assistente IA (API real)", () => {
  exigirCredenciais();

  test("política, configuração e histórico reais (somente leitura)", async ({ page }) => {
    const politica = (await (await page.request.get("/api/v1/ia/politica")).json()) as { versao: string };
    await page.goto("/assistente?aba=configuracao");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { name: `Política de uso (versão ${politica.versao})` })).toBeVisible();
    await semProblemasDeLayout(page);
    await page.getByRole("tab", { name: /Histórico e revisão/ }).click();
    await expect(page).toHaveURL(/aba=historico/);
    await esperarConteudo(page);
    await semProblemasDeLayout(page);
  });

  test("pergunta real SEM custo (modo extrativo) e revisão marcada [E2E]", async ({ page }, info) => {
    const sessao = (await (await page.request.get("/api/v1/sessao")).json()) as { permissoes?: string[] };
    const permissoes = sessao.permissoes ?? [];
    test.skip(!permissoes.includes("ia.usar"), "O usuário E2E não pode perguntar ao assistente (ia.usar).");
    const config = (await (await page.request.get("/api/v1/ia/configuracao")).json()) as {
      habilitada: boolean;
      politica_versao: string | null;
      politica_atual: string;
      orcamento_mensal_usd: string;
      modo: string;
    };
    const liberada = config.habilitada && config.politica_versao === config.politica_atual;
    // nunca gerar custo: com provedor configurado e IA já liberada, não perguntamos
    test.skip(liberada && config.modo !== "extrativo", "Provedor configurado: a pergunta poderia ter custo; teste pulado.");
    test.skip(!liberada && !permissoes.includes("ia.configurar"), "IA desabilitada e o usuário E2E não pode habilitá-la.");

    let restaurar: { habilitada: boolean; orcamento: string } | null = null;
    if (!liberada) {
      // habilita com orçamento US$ 0,00 (≤ 50,00): sem provedor nem custo, mesmo que haja chave no servidor
      restaurar = { habilitada: config.habilitada, orcamento: config.orcamento_mensal_usd };
      await page.goto("/assistente?aba=configuracao");
      await esperarConteudo(page);
      await page.getByLabel("Habilitar o assistente IA nesta organização").check();
      await page.getByLabel(/Li e aceito a política de uso/).check();
      await page.getByLabel(/Orçamento mensal/).fill("0,00");
      await page.getByRole("button", { name: "Salvar configuração" }).click();
      await expect(page.getByText("Configuração salva")).toBeVisible();
    }
    try {
      const pergunta = `[E2E ${info.project.name} ${Date.now()}] Quais documentos sustentam os dossiês? (teste automatizado)`;
      await page.goto("/assistente");
      await esperarConteudo(page);
      await page.getByLabel("Sua pergunta").fill(pergunta);
      await page.getByRole("button", { name: "Perguntar ao assistente" }).click();
      const resposta = page.getByRole("region", { name: "Resposta" });
      await expect(resposta.getByText("Revisão humana obrigatória", { exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(resposta.getByText("Modo extrativo", { exact: true })).toBeVisible();
      await expect(resposta.getByText(/não houve custo/)).toBeVisible();
      await semProblemasDeLayout(page);

      if (permissoes.includes("ia.revisar")) {
        await page.goto("/assistente?aba=historico");
        await esperarConteudo(page);
        const item = page.getByRole("article", { name: pergunta });
        await item.getByRole("button", { name: /^Registrar revisão/ }).click();
        const dialogo = page.getByRole("dialog", { name: "Registrar revisão humana" });
        await dialogo.getByLabel("Nota da revisão (obrigatória)").fill("[E2E] Revisão registrada por teste automatizado.");
        await dialogo.getByRole("button", { name: "Registrar revisão" }).click();
        await expect(item.getByText("Revisada por pessoa")).toBeVisible();
      }
    } finally {
      if (restaurar) {
        // devolve a situação anterior (desabilitar não exige aceite)
        await page.goto("/assistente?aba=configuracao");
        await esperarConteudo(page);
        const habilitar = page.getByLabel("Habilitar o assistente IA nesta organização");
        if (restaurar.habilitada) await habilitar.check();
        else await habilitar.uncheck();
        if (restaurar.habilitada) await page.getByLabel(/Li e aceito a política de uso/).check();
        await page.getByLabel(/Orçamento mensal/).fill(restaurar.orcamento.replace(".", ","));
        await page.getByRole("button", { name: "Salvar configuração" }).click();
        await expect(page.getByText("Configuração salva")).toBeVisible();
      }
    }
  });
});
