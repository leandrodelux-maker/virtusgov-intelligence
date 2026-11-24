import { randomBytes } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import {
  descreverStatusPublicacao,
  lerProjecao,
  linhaDoTempoPublicacao,
  slugValido,
  validarSolicitacao,
  type BrutosSolicitacao,
} from "../src/lib/regras-saas";

import { esperarConteudo, excessoHorizontal, exigirCredenciais, violacoesGraves } from "./apoio";
import { problema, simularApi } from "./simulada";
import {
  DOSSIE_FIXTURE,
  MENSAGEM_ONBOARDING,
  PUBLICACAO_EM_REVISAO,
  PUBLICACAO_PUBLICADA,
  SLUG_FIXTURE,
} from "./simulada-saas";

async function semProblemasDeLayout(page: Page) {
  expect(await violacoesGraves(page)).toEqual([]);
  expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
}

const SOLICITACAO: BrutosSolicitacao = {
  instituicao: "Prefeitura Sintética (FIXTURE)",
  tipo: "prefeitura",
  cnpj: "99.999.999/0001-91",
  municipio_ibge: "",
  contato_nome: "Contato Fixture",
  contato_email: "contato@example.invalid",
  mensagem: "",
  consentimento: true,
};

test.describe("Publicações e portal: regras do cliente (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  test("projeção: só campos da lista branca, com tipos conferidos; ausência ≠ zero", () => {
    const lida = lerProjecao({
      titulo: "Resumo",
      exercicio: 2025,
      emenda: { codigo: "71100002", ano: 2025 },
      plano_de_trabalho: { status: "submetido" },
      elegibilidade: [{ despesa: "Material", situacao: "condicionado" }, { despesa: 1 }],
      pagamento_federal_brl: null,
      ressalvas: ["R1", 2],
      fontes: [],
      documentos: [{ nome: "nunca exibido" }],
      cpf: "000.000.000-00",
    });
    expect(lida).toEqual({
      titulo: "Resumo",
      exercicio: 2025,
      emenda: { codigo: "71100002", ano: 2025 },
      planoStatus: "submetido",
      elegibilidade: [{ despesa: "Material", situacao: "condicionado" }],
      pagamentoFederalBrl: null,
      ressalvas: ["R1"],
      fontes: [],
      observacao: null,
    });
    expect(lerProjecao(null).elegibilidade).toEqual([]);
    expect(lerProjecao({ pagamento_federal_brl: "abc" }).pagamentoFederalBrl).toBeNull();
  });

  test("linha do tempo e status da publicação; identificador do portal", () => {
    const base = { criada_em: "2026-11-22T10:00:00Z", enviada_em: null, revisada_em: null, publicada_em: null, retirada_em: null };
    expect(linhaDoTempoPublicacao({ ...base, status: "rascunho" }).map((m) => m.concluido)).toEqual([true, false, false]);
    const rejeitada = linhaDoTempoPublicacao({ ...base, status: "rejeitada", enviada_em: "2026-11-22T11:00:00Z", revisada_em: "2026-11-22T12:00:00Z" });
    expect(rejeitada.at(-1)).toEqual({ rotulo: "Rejeitada na revisão", instante: "2026-11-22T12:00:00Z", concluido: true });
    const retirada = linhaDoTempoPublicacao({
      ...base,
      status: "retirada",
      enviada_em: "2026-11-22T11:00:00Z",
      publicada_em: "2026-11-22T12:00:00Z",
      retirada_em: "2026-11-23T12:00:00Z",
    });
    expect(retirada.map((m) => m.rotulo)).toEqual([
      "Rascunho preparado",
      "Enviada à revisão",
      "Aprovada por outra pessoa e publicada",
      "Retirada do portal",
    ]);
    expect(descreverStatusPublicacao("em_revisao").rotulo).toBe("Em revisão");
    expect(slugValido(SLUG_FIXTURE)).toBe(true);
    expect(slugValido("Org_X")).toBe(false);
    expect(slugValido("a".repeat(81))).toBe(false);
  });

  test("solicitação de acesso: CNPJ com DV (só dígitos no envio) e consentimento obrigatório", () => {
    expect(validarSolicitacao(SOLICITACAO).dados).toEqual({
      instituicao: "Prefeitura Sintética (FIXTURE)",
      tipo: "prefeitura",
      cnpj: "99999999000191",
      municipio_ibge: null,
      contato_nome: "Contato Fixture",
      contato_email: "contato@example.invalid",
      mensagem: null,
      consentimento: true,
    });
    const erros = validarSolicitacao({ ...SOLICITACAO, cnpj: "11.804.208/0001-81", consentimento: false, municipio_ibge: "52134" }).erros;
    expect(erros.cnpj).toMatch(/verificadores/);
    expect(erros.consentimento).toMatch(/consentir/);
    expect(erros.municipio_ibge).toMatch(/7 dígitos/);
    expect(validarSolicitacao({ ...SOLICITACAO, tipo: "empresa" }).erros.tipo).toBeTruthy();
  });
});

test.describe("Publicações do portal (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("revisão por outra pessoa: prévia idêntica ao portal, linha do tempo e aprovação com nota", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/configuracoes/publicacoes");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Publicações do portal público");
    await expect(page.getByText("Selecione uma publicação")).toBeVisible();
    await page.getByRole("link", { name: /Resumo do custeio da APS \(FIXTURE\)/ }).click();
    await expect(page).toHaveURL(new RegExp(`publicacao=${PUBLICACAO_EM_REVISAO}`));
    const detalhe = page.getByRole("region", { name: "Resumo do custeio da APS (FIXTURE)" });
    await expect(detalhe.getByText("Em revisão", { exact: true })).toBeVisible();
    const previa = detalhe.getByRole("region", { name: /Prévia — exatamente como aparecerá no portal/ });
    await expect(previa.getByText("Código 71100002 (2025)")).toBeVisible();
    await expect(previa.getByText("R$ 250.000,00")).toBeVisible();
    await expect(previa.getByText("Material de consumo da UBS (FIXTURE)")).toBeVisible();
    await expect(previa.getByText(/pagamento federal não equivale a saldo municipal/)).toBeVisible();
    const linha = detalhe.getByRole("region", { name: "Linha do tempo" });
    await expect(linha.getByText("Enviada à revisão")).toBeVisible();
    await expect(linha.getByText("22/11/2026, 09:00")).toBeVisible();
    await expect(linha.getByRole("listitem").filter({ hasText: "Aprovada por outra pessoa e publicada" })).toContainText("pendente");
    await expect(detalhe.getByText("Preparada por Revisora Fixture (outra pessoa)")).toBeVisible();
    await expect(detalhe.getByText(/Revisada por/)).toHaveCount(0);
    await semProblemasDeLayout(page);

    await detalhe.getByRole("button", { name: "Aprovar e publicar" }).click();
    const dialogo = page.getByRole("dialog", { name: "Aprovar e publicar" });
    await expect(dialogo.getByText(/ficará visível para qualquer pessoa no portal público/)).toBeVisible();
    await dialogo.getByLabel("Nota da revisão (opcional)").fill("Conferido com o dossiê (FIXTURE).");
    await dialogo.getByRole("button", { name: "Aprovar e publicar" }).click();
    await expect(dialogo).toBeHidden();
    await expect(page.getByText("Publicação aprovada: já está visível no portal público.")).toBeVisible();
    await expect(detalhe.getByText("Publicada", { exact: true })).toBeVisible();
    await expect(detalhe.getByText(/Revisada por Usuária Fixture/)).toBeVisible();
    const aprovar = requisicoes.find((r) => r.url.pathname.endsWith(`/${PUBLICACAO_EM_REVISAO}/aprovar`));
    expect(JSON.parse(aprovar?.corpo ?? "{}")).toEqual({ nota: "Conferido com o dossiê (FIXTURE)." });
  });

  test("rascunho próprio: criar, enviar à revisão; aprovar e rejeitar ficam desabilitados para quem preparou (quatro olhos)", async ({
    page,
  }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/configuracoes/publicacoes");
    await esperarConteudo(page);
    await page.getByRole("button", { name: "Novo rascunho" }).click();
    const novo = page.getByRole("dialog", { name: "Novo rascunho de publicação" });
    await expect(novo.getByLabel("Dossiê de origem")).toBeFocused();
    await novo.getByRole("button", { name: "Criar rascunho" }).click();
    await expect(novo.getByText("Escolha o dossiê de origem.")).toBeVisible();
    await novo.getByLabel("Dossiê de origem").selectOption(DOSSIE_FIXTURE);
    await expect(novo.getByLabel("Título público")).toHaveValue("Custeio da atenção primária (FIXTURE)");
    await novo.getByRole("button", { name: "Criar rascunho" }).click();
    await expect(novo).toBeHidden();
    const criar = requisicoes.find((r) => r.url.pathname === "/api/v1/publicacoes" && r.metodo === "POST");
    expect(JSON.parse(criar?.corpo ?? "{}")).toEqual({ dossie_id: DOSSIE_FIXTURE, titulo: "Custeio da atenção primária (FIXTURE)" });
    const detalhe = page.getByRole("region", { name: "Custeio da atenção primária (FIXTURE)" });
    await expect(detalhe.getByText("Rascunho", { exact: true })).toBeVisible();

    await detalhe.getByRole("button", { name: "Enviar à revisão" }).click();
    await page.getByRole("dialog", { name: "Enviar à revisão" }).getByRole("button", { name: "Enviar à revisão" }).click();
    await expect(detalhe.getByText("Em revisão", { exact: true })).toBeVisible();

    // preparada_por_id = usuário da sessão: o cliente nem abre a confirmação (o servidor também recusaria)
    await expect(detalhe.getByText("Preparada por você")).toBeVisible();
    const aprovar = detalhe.getByRole("button", { name: "Aprovar e publicar" });
    await expect(aprovar).toBeDisabled();
    await expect(detalhe.getByRole("button", { name: "Rejeitar" })).toBeDisabled();
    await expect(aprovar).toHaveAccessibleDescription(/Pela regra dos quatro olhos/);
    await expect(detalhe.getByText(/Você preparou esta publicação\. Pela regra dos quatro olhos/)).toBeVisible();
    expect(requisicoes.some((r) => /\/(aprovar|rejeitar)$/.test(r.url.pathname))).toBe(false);
    await semProblemasDeLayout(page);
  });

  test("retirar do portal pede confirmação (foco em Cancelar) e mantém o registro", async ({ page }) => {
    await simularApi(page);
    await page.goto(`/configuracoes/publicacoes?publicacao=${PUBLICACAO_PUBLICADA}`);
    await esperarConteudo(page);
    const detalhe = page.getByRole("region", { name: "Resumo publicado de equipamentos (FIXTURE)" });
    await expect(detalhe.getByText("Nota da revisão:")).toBeVisible();
    await detalhe.getByRole("button", { name: "Retirar do portal" }).click();
    const dialogo = page.getByRole("dialog", { name: "Retirar do portal" });
    await expect(dialogo.getByRole("button", { name: "Cancelar" })).toBeFocused();
    await dialogo.getByRole("button", { name: "Retirar do portal" }).click();
    await expect(detalhe.getByText("Retirada do portal", { exact: true }).first()).toBeVisible();
    await expect(detalhe.getByRole("region", { name: "Linha do tempo" }).getByText(/Retirada do portal —/)).toBeVisible();
  });

  test("analista prepara, mas não aprova nem retira", async ({ page }) => {
    await simularApi(page, { papel: "analista" });
    await page.goto(`/configuracoes/publicacoes?publicacao=${PUBLICACAO_EM_REVISAO}`);
    await esperarConteudo(page);
    await expect(page.getByRole("button", { name: "Novo rascunho" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Aprovar e publicar" })).toHaveCount(0);
    await expect(page.getByText("Aguardando a aprovação de quem tem permissão de aprovar publicações.")).toBeVisible();
  });
});

test.describe("Portal público e solicitação de acesso (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("portal: marca da organização, aviso, só publicações aprovadas e detalhe da projeção, sem sessão", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto(`/portal/${SLUG_FIXTURE}`);
    await esperarConteudo(page);
    await expect(page.getByRole("navigation", { name: "Navegação principal" })).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Organização FIXTURE (simulada)");
    const logo = page.getByRole("img", { name: "Logo de Organização FIXTURE (simulada)" });
    await expect(logo).toHaveAttribute("src", `/api/v1/publico/${SLUG_FIXTURE}/logo`);
    await expect.poll(() => logo.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    // cor da marca (#1a304c) com texto branco legível
    const cabecalho = page.locator("main header").first();
    await expect(cabecalho).toHaveCSS("background-color", "rgb(26, 48, 76)");
    await expect(cabecalho).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(page.getByText(/Documentos privados não são publicados/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Publicações (1)" })).toBeVisible();
    await expect(page.getByText("Resumo do custeio da APS (FIXTURE)")).toHaveCount(0);
    await semProblemasDeLayout(page);

    await page.getByRole("link", { name: /Resumo publicado de equipamentos \(FIXTURE\)/ }).click();
    await expect(page).toHaveURL(new RegExp(`/portal/${SLUG_FIXTURE}/${PUBLICACAO_PUBLICADA}$`));
    await expect(page.getByRole("heading", { level: 2, name: "Resumo publicado de equipamentos (FIXTURE)" })).toBeVisible();
    await expect(page.getByText("Código 71100002 (2025)")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Elegibilidade das despesas" })).toBeVisible();
    await expect(page.getByText("Publicada em 21/11/2026, 12:00")).toBeVisible();
    await semProblemasDeLayout(page);
    expect(requisicoes.some((r) => r.url.pathname === "/api/v1/sessao")).toBe(false);
    expect(requisicoes.every((r) => !r.cabecalhos["x-csrf-token"])).toBe(true);
  });

  test("portal: 404 amigável (endereço inexistente, identificador inválido e publicação desconhecida)", async ({ page }) => {
    const { requisicoes } = await simularApi(page);
    await page.goto("/portal/inexistente");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Portal não encontrado");
    await expect(page.getByText("Não há portal público neste endereço.", { exact: false })).toBeVisible();
    await semProblemasDeLayout(page);

    const antes = requisicoes.length;
    await page.goto("/portal/Org_Invalida");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Portal não encontrado");
    expect(requisicoes.slice(antes).some((r) => r.url.pathname.startsWith("/api/v1/publico/"))).toBe(false);

    await page.goto(`/portal/${SLUG_FIXTURE}/${PUBLICACAO_EM_REVISAO}`);
    await expect(page.getByText("Publicação não encontrada")).toBeVisible();
    await expect(page.getByText(/ainda não foi aprovado ou foi retirado/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Voltar às publicações" })).toHaveAttribute("href", `/portal/${SLUG_FIXTURE}`);
  });

  test("solicitar acesso: validação no cliente, consentimento e 202 com a mensagem do servidor", async ({ page }) => {
    // sem sessão: a página de entrada não redireciona para o painel
    const { requisicoes } = await simularApi(page, {
      rotas: { "GET /api/v1/sessao": (route) => problema(route, 401, "Sessão inválida ou expirada. Entre novamente.") },
    });
    await page.goto("/entrar");
    await page.getByRole("link", { name: "Solicitar acesso institucional" }).click();
    await expect(page).toHaveURL(/\/solicitar-acesso$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Solicitar acesso ao VirtusGov");
    await semProblemasDeLayout(page);

    await page.getByRole("button", { name: "Enviar solicitação" }).click();
    await expect(page.getByLabel("Nome da instituição")).toBeFocused();
    await page.getByLabel("Nome da instituição").fill(SOLICITACAO.instituicao);
    await page.getByLabel("Tipo de instituição").selectOption("prefeitura");
    await page.getByLabel("CNPJ da instituição").fill("11.804.208/0001-81");
    await page.getByLabel("Nome de quem solicita").fill(SOLICITACAO.contato_nome);
    await page.getByLabel("E-mail institucional para retorno").fill(SOLICITACAO.contato_email);
    await page.getByRole("button", { name: "Enviar solicitação" }).click();
    await expect(page.getByText("CNPJ inválido: os dígitos verificadores não conferem.")).toBeVisible();
    await expect(page.getByText("É necessário consentir com o uso dos dados de contato para o retorno.")).toBeVisible();
    expect(requisicoes.some((r) => r.url.pathname === "/api/v1/onboarding/solicitacoes")).toBe(false);

    await page.getByLabel("CNPJ da instituição").fill(SOLICITACAO.cnpj);
    await page.getByLabel(/Autorizo o uso do nome e do e-mail/).check();
    await page.getByRole("button", { name: "Enviar solicitação" }).click();
    await expect(page.getByText("Solicitação recebida", { exact: true })).toBeVisible();
    await expect(page.getByText(MENSAGEM_ONBOARDING)).toBeVisible();
    const envio = requisicoes.find((r) => r.url.pathname === "/api/v1/onboarding/solicitacoes");
    expect(JSON.parse(envio?.corpo ?? "{}")).toEqual({
      instituicao: SOLICITACAO.instituicao,
      tipo: "prefeitura",
      cnpj: "99999999000191",
      municipio_ibge: null,
      contato_nome: SOLICITACAO.contato_nome,
      contato_email: SOLICITACAO.contato_email,
      mensagem: null,
      consentimento: true,
    });
    expect(envio?.url.search).toBe("");
    expect(await page.evaluate(() => JSON.stringify({ ...window.localStorage, ...window.sessionStorage }))).not.toContain(
      SOLICITACAO.contato_email,
    );
  });

  test("solicitar acesso: limite por IP (429) explicado", async ({ page }) => {
    await simularApi(page);
    await page.goto("/solicitar-acesso");
    await page.getByLabel("Nome da instituição").fill("Prefeitura LIMITE (FIXTURE)");
    await page.getByLabel("Tipo de instituição").selectOption("prefeitura");
    await page.getByLabel("CNPJ da instituição").fill(SOLICITACAO.cnpj);
    await page.getByLabel("Nome de quem solicita").fill(SOLICITACAO.contato_nome);
    await page.getByLabel("E-mail institucional para retorno").fill(SOLICITACAO.contato_email);
    await page.getByLabel(/Autorizo o uso do nome e do e-mail/).check();
    await page.getByRole("button", { name: "Enviar solicitação" }).click();
    const alerta = page.getByRole("alert").filter({ hasText: "Muitas tentativas" });
    await expect(alerta).toContainText("cerca de 60 minutos");
    await expect(page.getByRole("button", { name: "Enviar solicitação" })).toBeVisible();
  });
});

test.describe("Publicações, portal e solicitação de acesso (API real)", () => {
  exigirCredenciais();

  test("publicações reais (somente leitura) e portal inexistente sem sessão", async ({ page }) => {
    await page.goto("/configuracoes/publicacoes");
    await esperarConteudo(page);
    await semProblemasDeLayout(page);

    await page.context().clearCookies();
    await page.goto(`/portal/e2e-inexistente-${randomBytes(4).toString("hex")}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Portal não encontrado");
    await semProblemasDeLayout(page);
  });

  test("solicitar acesso real: validação no cliente bloqueia CNPJ inválido (nada é enviado)", async ({ page }) => {
    const enviados: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/v1/onboarding/")) enviados.push(r.url());
    });
    await page.goto("/solicitar-acesso");
    await page.getByLabel("Nome da instituição").fill("[E2E] Instituição de teste — não enviar");
    await page.getByLabel("CNPJ da instituição").fill("11.804.208/0001-81");
    await page.getByRole("button", { name: "Enviar solicitação" }).click();
    await expect(page.getByText("CNPJ inválido: os dígitos verificadores não conferem.")).toBeVisible();
    expect(enviados).toEqual([]);
    await semProblemasDeLayout(page);
  });
});
