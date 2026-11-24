import { randomBytes } from "node:crypto";

import { expect, test } from "@playwright/test";

import {
  descreverAgenda,
  mascararTelefone,
  normalizarSujeito,
  periodoPadrao,
  validarAssinatura,
  validarPeriodo,
  type BrutosAssinatura,
} from "../src/lib/assinaturas-alertas";

import { esperarConteudo, excessoHorizontal, exigirCredenciais, violacoesGraves } from "./apoio";
import {
  SHA_EVENTO,
  simularApi,
  TOKEN_DESCADASTRO_INVALIDO,
  TOKEN_DESCADASTRO_LIMITE,
  TOKEN_DESCADASTRO_OK,
} from "./simulada";

const BASE: BrutosAssinatura = {
  nome: "Contratações FIXTURE",
  tipos: ["pncp.contratacao"],
  escopo: "cobertura",
  municipio_ibge: "",
  sujeito: "",
  canal: "email",
  telefone: "",
  consentimento: false,
  frequencia: "semanal",
  hora_envio: "8",
  dia_semana: "1",
  fuso: "America/Sao_Paulo",
};

test.describe("Alertas: regras do cliente (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  test("assinatura por e-mail gera o corpo do contrato (AssinaturaIn)", () => {
    expect(validarAssinatura(BASE)).toEqual({
      erros: {},
      dados: {
        nome: "Contratações FIXTURE",
        tipos: ["pncp.contratacao"],
        municipio_ibge: null,
        sujeito: null,
        canal: "email",
        telefone: null,
        consentimento_whatsapp: false,
        frequencia: "semanal",
        hora_envio: 8,
        dia_semana: 1,
        fuso: "America/Sao_Paulo",
      },
    });
  });

  test("WhatsApp exige número com país e DDD e consentimento explícito", () => {
    const sem = validarAssinatura({ ...BASE, canal: "whatsapp", telefone: "(62) 9999-0000" });
    expect(sem.erros.telefone).toMatch(/12 ou 13 dígitos/);
    expect(sem.erros.consentimento).toMatch(/consentimento/);
    const ok = validarAssinatura({ ...BASE, canal: "whatsapp", telefone: "+55 (62) 90000-0000", consentimento: true });
    expect(ok.dados?.telefone).toBe("5562900000000");
    expect(ok.dados?.consentimento_whatsapp).toBe(true);
    expect(mascararTelefone("0000")).toBe("•••• 0000");
  });

  test("escopo: município com 7 dígitos; sujeito normalizado (CNPJ só dígitos, com DV)", () => {
    expect(validarAssinatura({ ...BASE, escopo: "municipio", municipio_ibge: "521340" }).erros.municipio_ibge).toBeTruthy();
    expect(normalizarSujeito("11.804.208/0001-80")).toEqual({ sujeito: "11804208000180" });
    expect(normalizarSujeito("11.804.208/0001-81").erro).toMatch(/verificadores/);
    // CNPJ alfanumérico com máscara: sem pontuação, em maiúsculas e com DV conferido
    expect(normalizarSujeito("12.abc.345/01de-35")).toEqual({ sujeito: "12ABC34501DE35" });
    expect(normalizarSujeito("12.ABC.345/01DE-36").erro).toMatch(/verificadores/);
    expect(normalizarSujeito("fixture-1-000101/2025")).toEqual({ sujeito: "FIXTURE-1-000101/2025" });
    expect(normalizarSujeito("a b").erro).toBeTruthy();
    expect(validarAssinatura({ ...BASE, tipos: [] }).erros.tipos).toBeTruthy();
    expect(validarAssinatura({ ...BASE, tipos: ["inexistente"] }).erros.tipos).toBeTruthy();
    expect(validarAssinatura({ ...BASE, fuso: "Brasilia" }).erros.fuso).toBeTruthy();
  });

  test("agenda legível e período do relatório (até 366 dias, fim ≥ início)", () => {
    expect(descreverAgenda({ frequencia: "imediata", hora_envio: 8, dia_semana: 1, fuso: "America/Sao_Paulo" })).toMatch(
      /^Imediata/,
    );
    expect(descreverAgenda({ frequencia: "semanal", hora_envio: 7, dia_semana: 7, fuso: "America/Manaus" })).toBe(
      "Resumo semanal — domingo às 07h, Amazonas (leste) (America/Manaus)",
    );
    expect(periodoPadrao(new Date("2026-11-24T02:00:00Z"))).toEqual({ inicio: "2026-11-01", fim: "2026-11-23" });
    expect(validarPeriodo("2026-11-10", "2026-11-01").erros.fim).toMatch(/posterior/);
    expect(validarPeriodo("2025-01-01", "2026-01-03").erros.fim).toMatch(/366/);
    expect(validarPeriodo("2025-01-01", "2026-01-02").periodo).toEqual({ inicio: "2025-01-01", fim: "2026-01-02" });
  });
});

test.describe("Alertas e relatórios (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("eventos verificáveis: registro, versão, SHA-256 abreviado com cópia e ausência de link oficial", async ({
    page,
    context,
  }, info) => {
    await simularApi(page);
    await page.goto("/alertas");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Alertas");
    await expect(page.getByRole("tab", { name: /Eventos recentes/ })).toHaveAttribute("aria-selected", "true");
    const evento = page.getByRole("article", { name: /Aquisição de material de expediente \(FIXTURE\)/ });
    await expect(evento).toContainText("Contratação publicada no PNCP");
    await expect(evento).toContainText("00000000-0000-7000-8000-0000000f0001");
    await expect(evento).toContainText("versão 1");
    await expect(evento.locator(`code[title="${SHA_EVENTO}"]`)).toHaveText(`${SHA_EVENTO.slice(0, 12)}…`);
    await expect(evento).toContainText("Sem link oficial informado pela fonte.");
    await expect(page.getByText(/Só fontes ativas com contrato verificado geram eventos/)).toBeVisible();
    if (!info.project.use.isMobile) {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await evento.getByRole("button", { name: /Copiar SHA-256 completo/ }).click();
      await expect(evento.getByText("SHA-256 copiado.")).toBeAttached();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(SHA_EVENTO);
    }
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });

  test("assinatura opt-in: WhatsApp recusado (canal_indisponivel) com motivo; e-mail criado, pausado e excluído", async ({
    page,
  }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/alertas?aba=assinaturas");
    await esperarConteudo(page);
    const painel = page.getByRole("tabpanel", { name: /Minhas assinaturas/ });
    await expect(painel.getByText("Você ainda não assina nenhum alerta")).toBeVisible();
    await expect(painel.getByText("Alertas só para quem assina (opt-in)")).toBeVisible();

    await painel.getByLabel("Nome da assinatura").fill("Contratações de Moiporá (FIXTURE)");
    await painel.getByRole("checkbox", { name: "Contratação publicada no PNCP" }).check();
    await painel.getByRole("radio", { name: "WhatsApp" }).check();
    await painel.getByLabel("Número do WhatsApp").fill("55 62 90000-0000");
    await painel.getByRole("radio", { name: "Resumo diário" }).check();
    // sem consentimento: barrado no cliente
    await painel.getByRole("button", { name: "Assinar alertas" }).click();
    await expect(painel.getByText("O envio por WhatsApp exige o seu consentimento explícito.")).toBeVisible();
    expect(requisicoes.some((r) => r.metodo === "POST")).toBe(false);

    await painel.getByRole("checkbox", { name: /Autorizo o envio de alertas por WhatsApp/ }).check();
    await painel.getByRole("button", { name: "Assinar alertas" }).click();
    const aviso = painel.getByRole("alert").filter({ hasText: "Canal WhatsApp indisponível" });
    await expect(aviso).toContainText("não habilitado nesta instalação");
    await expect(painel.getByRole("radio", { name: "WhatsApp" })).toBeDisabled();
    await expect(painel.getByText(/Indisponível: Canal WhatsApp não habilitado/)).toBeVisible();
    await expect(painel.getByLabel("Número do WhatsApp")).toHaveCount(0); // número descartado
    const tentativa = requisicoes.find((r) => r.metodo === "POST");
    expect(JSON.parse(tentativa?.corpo ?? "{}")).toMatchObject({
      canal: "whatsapp",
      telefone: "5562900000000",
      consentimento_whatsapp: true,
      frequencia: "diaria",
    });

    // e-mail: criado
    await expect(painel.getByRole("radio", { name: "E-mail" })).toBeChecked();
    await painel.getByRole("button", { name: "Assinar alertas" }).click();
    const cartao = painel.getByRole("article", { name: "Contratações de Moiporá (FIXTURE)" });
    await expect(cartao).toBeVisible();
    await expect(cartao).toContainText("Ativa");
    await expect(cartao).toContainText("Resumo diário — todos os dias às 08h");
    await expect(painel.getByText(/Assinatura “Contratações de Moiporá \(FIXTURE\)” criada/)).toBeVisible();

    await cartao.getByRole("button", { name: /Pausar a assinatura/ }).click();
    await expect(cartao).toContainText("Pausada");
    expect(JSON.parse(requisicoes.filter((r) => r.metodo === "PATCH").at(-1)?.corpo ?? "{}")).toEqual({ ativa: false });

    await cartao.getByRole("button", { name: /Excluir a assinatura/ }).click();
    const dialogo = page.getByRole("dialog", { name: "Excluir assinatura" });
    await expect(dialogo.getByRole("button", { name: "Cancelar" })).toBeFocused();
    await dialogo.getByRole("button", { name: "Excluir definitivamente" }).click();
    await expect(painel.getByText("Você ainda não assina nenhum alerta")).toBeVisible();
    expect(requisicoes.some((r) => r.metodo === "DELETE")).toBe(true);
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });

  test("registro de entregas: status, tentativas, último erro e motivo de cancelamento", async ({ page }) => {
    await simularApi(page);
    await page.goto("/alertas?aba=entregas");
    await esperarConteudo(page);
    const tabela = page.getByRole("tabpanel", { name: /Registro de entregas/ }).getByRole("table");
    const falha = tabela.getByRole("row", { name: /Falha temporária/ });
    await expect(falha).toContainText("SMTP indisponível (FIXTURE)");
    await expect(falha).toContainText("2");
    const cancelada = tabela.getByRole("row", { name: /Cancelado/ });
    await expect(cancelada).toContainText("Descadastrado pelo link do e-mail");
    await expect(page.getByText("Você vê as entregas de toda a organização (permissão de auditoria).")).toBeVisible();
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });

  test("relatório por período: fontes, ressalvas, hash e CSV do mesmo período", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/relatorios");
    await esperarConteudo(page);
    await expect(page.getByText("Escolha o período e gere o relatório")).toBeVisible();
    expect(requisicoes.some((r) => r.url.pathname === "/api/v1/relatorios/alertas")).toBe(false);

    await page.getByLabel("Data inicial").fill("2026-11-10");
    await page.getByLabel("Data final").fill("2026-11-01");
    await page.getByRole("button", { name: "Gerar relatório" }).click();
    await expect(page.getByText("A data final deve ser igual ou posterior à inicial.")).toBeVisible();

    await page.getByLabel("Data inicial").fill("2026-11-01");
    await page.getByLabel("Data final").fill("2026-11-24");
    await page.getByRole("button", { name: "Gerar relatório" }).click();
    await expect(page).toHaveURL(/inicio=2026-11-01&fim=2026-11-24/);
    await expect(page.getByText("01/11/2026 a 24/11/2026 (America/Sao_Paulo)")).toBeVisible();
    await expect(page.locator(`code[title="${"9f".repeat(32)}"]`)).toBeVisible();
    await expect(page.getByRole("list", { name: "Ressalvas do relatório" })).toContainText("autoriza despesa");
    const fontes = page.getByRole("region", { name: "Fontes", exact: true }).getByRole("table");
    await expect(fontes.getByRole("row", { name: /CGU/ })).toContainText("Não verificada");
    await expect(fontes.getByRole("row", { name: /PNCP/ })).toContainText("Ativa");
    await expect(page.getByRole("region", { name: "Eventos por tipo", exact: true })).toContainText(
      "Contratação publicada no PNCP",
    );

    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Baixar relatório (CSV)" }).click();
    expect((await download).suggestedFilename()).toBe("alertas-20261101-20261124.csv");
    const csv = requisicoes.find((r) => r.url.pathname === "/api/v1/relatorios/alertas.csv");
    expect(Object.fromEntries(csv?.url.searchParams ?? [])).toEqual({ inicio: "2026-11-01", fim: "2026-11-24" });
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });
});

test.describe("Descadastro público de alertas (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("lê o token do fragmento, remove-o da URL e o envia só no corpo do POST", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto(`/alertas/descadastrar#token=${TOKEN_DESCADASTRO_OK}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Descadastrar alertas");
    // fora do shell autenticado: nenhuma navegação principal, nenhuma consulta de sessão necessária
    await expect(page.getByRole("navigation", { name: "Navegação principal" })).toHaveCount(0);
    await expect(page).toHaveURL(/\/alertas\/descadastrar$/);
    expect(page.url()).not.toContain(TOKEN_DESCADASTRO_OK);

    await page.getByRole("button", { name: "Confirmar descadastro" }).click();
    await expect(page.getByText("Descadastro concluído")).toBeVisible();
    await expect(page.getByText(/não receberá mais alertas desta assinatura/)).toBeVisible();
    const post = requisicoes.find((r) => r.url.pathname === "/api/v1/alertas/descadastrar");
    expect(post?.metodo).toBe("POST");
    expect(post?.url.search).toBe("");
    expect(JSON.parse(post?.corpo ?? "{}")).toEqual({ token: TOKEN_DESCADASTRO_OK });
    expect(requisicoes.every((r) => !r.url.href.includes(TOKEN_DESCADASTRO_OK))).toBe(true);
    expect(await page.evaluate(() => JSON.stringify({ ...window.localStorage, ...window.sessionStorage }))).not.toContain(
      TOKEN_DESCADASTRO_OK,
    );
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });

  test("link inválido (404), limite de tentativas (429) e link sem token", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto(`/alertas/descadastrar#token=${TOKEN_DESCADASTRO_INVALIDO}`);
    await page.getByRole("button", { name: "Confirmar descadastro" }).click();
    await expect(page.getByText("Link de descadastro inválido", { exact: true })).toBeVisible();
    await expect(page.getByText(/Link de descadastro inválido\. O link pode ter sido alterado/)).toBeVisible();

    // cada link do e-mail abre uma nova página (mudar só o fragmento não recarrega a página)
    await page.goto("about:blank");
    await page.goto(`/alertas/descadastrar#token=${TOKEN_DESCADASTRO_LIMITE}`);
    await page.getByRole("button", { name: "Confirmar descadastro" }).click();
    const limite = page.getByRole("alert").filter({ hasText: "Muitas tentativas" });
    await expect(limite).toContainText("cerca de 10 minutos");
    await expect(page.getByRole("button", { name: "Confirmar descadastro" })).toBeVisible();

    const antes = requisicoes.length;
    await page.goto("about:blank");
    await page.goto("/alertas/descadastrar#token=nao-hex");
    await expect(page.getByText("Link de descadastro inválido", { exact: true })).toBeVisible();
    await page.goto("about:blank");
    await page.goto("/alertas/descadastrar");
    await expect(page.getByText("Link de descadastro inválido", { exact: true })).toBeVisible();
    expect(requisicoes.slice(antes).some((r) => r.url.pathname === "/api/v1/alertas/descadastrar")).toBe(false);
  });
});

test.describe("Alertas e relatórios (API real)", () => {
  exigirCredenciais();

  test("tipos reais, eventos verificáveis (ou vazio explicado) e registro de entregas", async ({ page }) => {
    const tipos = (await (await page.request.get("/api/v1/alertas/tipos")).json()) as { descricao: string }[];
    expect(tipos.length).toBeGreaterThan(0);
    const eventos = (await (await page.request.get("/api/v1/alertas/eventos?limite=1")).json()) as {
      titulo: string;
      verificacao: { sha256: string };
    }[];

    await page.goto("/alertas");
    await esperarConteudo(page);
    if (eventos.length === 0) {
      await expect(page.getByText("Nenhum evento recente no escopo")).toBeVisible();
    } else {
      const sha = eventos[0]!.verificacao.sha256;
      await expect(page.locator(`code[title="${sha}"]`).first()).toBeVisible();
    }
    expect(await violacoesGraves(page)).toEqual([]);

    await page.getByRole("tab", { name: /Registro de entregas/ }).click();
    await expect(page).toHaveURL(/aba=entregas/);
    await esperarConteudo(page);
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });

  test("assinatura real por e-mail: criar e excluir (WhatsApp segue a resposta real do backend)", async ({
    page,
  }, info) => {
    const sessao = (await (await page.request.get("/api/v1/sessao")).json()) as { permissoes?: string[] };
    test.skip(!sessao.permissoes?.includes("alertas.receber"), "O usuário E2E não pode assinar alertas.");
    const nome = `Alerta E2E ${Date.now()}-${info.project.name}`;
    await page.goto("/alertas?aba=assinaturas");
    await esperarConteudo(page);
    const painel = page.getByRole("tabpanel", { name: /Minhas assinaturas/ });
    await painel.getByLabel("Nome da assinatura").fill(nome);
    await painel.getByRole("checkbox").first().check();
    await painel.getByRole("radio", { name: "Resumo semanal" }).check();
    await painel.getByRole("button", { name: "Assinar alertas" }).click();
    const cartao = painel.getByRole("article", { name: nome });
    await expect(cartao).toContainText("Resumo semanal");
    await cartao.getByRole("button", { name: /Excluir a assinatura/ }).click();
    await page.getByRole("dialog", { name: "Excluir assinatura" }).getByRole("button", { name: "Excluir definitivamente" }).click();
    await expect(painel.getByRole("article", { name: nome })).toHaveCount(0);
  });

  test("relatório real do mês corrente com hash e ressalvas", async ({ page }) => {
    const { inicio, fim } = periodoPadrao();
    await page.goto(`/relatorios?inicio=${inicio}&fim=${fim}`);
    await esperarConteudo(page);
    await expect(page.getByRole("list", { name: "Ressalvas do relatório" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Baixar relatório (CSV)" })).toBeVisible();
    expect(await violacoesGraves(page)).toEqual([]);
    expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
  });

  test("descadastro com token desconhecido: 404 explicado (rota pública, sem depender da sessão)", async ({
    page,
  }) => {
    await page.context().clearCookies();
    await page.goto(`/alertas/descadastrar#token=${randomBytes(32).toString("hex")}`);
    await page.getByRole("button", { name: "Confirmar descadastro" }).click();
    await expect(page.getByText("Link de descadastro inválido", { exact: true })).toBeVisible();
  });
});
