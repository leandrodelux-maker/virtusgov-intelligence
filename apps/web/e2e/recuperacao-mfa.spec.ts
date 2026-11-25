import fs from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import {
  normalizarCodigoRecuperacao,
  situacaoCodigos,
  textoArquivoCodigos,
  validarCodigoRecuperacao,
} from "../src/lib/recuperacao-mfa";

import { ehMobile, excessoHorizontal, exigirCredenciais, violacoesGraves } from "./apoio";
import { CSRF_FIXTURE, NOVOS_CODIGOS_FIXTURE, SENHA_FIXTURE, simularApi } from "./simulada";

/**
 * Códigos de recuperação do MFA (P11). O MFA NUNCA é ativado no usuário real dos E2E (quebraria
 * a sessão compartilhada): os fluxos de verificação e de geração usam a API simulada; com a API
 * real, só leituras e uma recusa sem efeito (409 `mfa_inativo`).
 */

async function semProblemasDeLayout(page: Page) {
  expect(await violacoesGraves(page)).toEqual([]);
  expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
}

test.describe("Códigos de recuperação: regras do cliente (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  test("normalização igual à do backend: hífen e espaços opcionais, minúsculas, O/I/L → 0/1/1", () => {
    expect(normalizarCodigoRecuperacao("ABCDE-FGHJK")).toBe("ABCDE-FGHJK");
    expect(normalizarCodigoRecuperacao("abcde fghjk")).toBe("ABCDE-FGHJK");
    expect(normalizarCodigoRecuperacao("abcdefghjk")).toBe("ABCDE-FGHJK");
    expect(normalizarCodigoRecuperacao("oil00-11xyz")).toBe("01100-11XYZ");
    // U não pertence ao alfabeto Crockford; tamanho diferente de 10 é recusado
    expect(normalizarCodigoRecuperacao("ABCDE-FGHJU")).toBeNull();
    expect(normalizarCodigoRecuperacao("ABCDE-FGHJ")).toBeNull();
    expect(normalizarCodigoRecuperacao("123456")).toBeNull();
  });

  test("validação com mensagens em português", () => {
    expect(validarCodigoRecuperacao("  ").erro).toMatch(/Informe um dos seus códigos/);
    expect(validarCodigoRecuperacao("123456").erro).toMatch(/XXXXX-XXXXX/);
    expect(validarCodigoRecuperacao("fxtr0aaaa1")).toEqual({ codigo: "FXTR0-AAAA1" });
  });

  test("situação dos códigos restantes e arquivo .txt", () => {
    expect(situacaoCodigos(0)).toBe("nenhum");
    expect(situacaoCodigos(2)).toBe("poucos");
    expect(situacaoCodigos(3)).toBe("suficientes");
    const texto = textoArquivoCodigos(["AAAAA-BBBBB", "CCCCC-DDDDD"], "pessoa@example.invalid", "24/11/2026, 12:00");
    expect(texto).toContain("Conta: pessoa@example.invalid");
    expect(texto).toContain("01. AAAAA-BBBBB\r\n02. CCCCC-DDDDD");
    expect(texto).toMatch(/invalida todos os anteriores/);
  });
});

test.describe("Códigos de recuperação (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("login com MFA pendente concluído com código de recuperação (minúsculas, sem hífen)", async ({ page }) => {
    const { requisicoes } = await simularApi(page, { mfaPendente: true });
    await page.goto("/verificacao");
    await expect(page.getByLabel("Código de verificação")).toBeVisible();
    await page.getByRole("button", { name: "Usar código de recuperação" }).click();
    const campo = page.getByLabel("Código de recuperação");
    await expect(campo).toBeFocused();
    await semProblemasDeLayout(page);

    await page.getByRole("button", { name: "Entrar com o código de recuperação" }).click();
    await expect(page.getByText("Informe um dos seus códigos de recuperação.")).toBeVisible();
    await campo.fill("123456");
    await page.getByRole("button", { name: "Entrar com o código de recuperação" }).click();
    await expect(page.getByText(/10 letras ou números, no formato XXXXX-XXXXX/)).toBeVisible();
    expect(requisicoes.some((r) => r.url.pathname === "/api/v1/auth/mfa/recuperar")).toBe(false);

    // código bem formado, mas inexistente/usado: erro do servidor no próprio campo
    await campo.fill("zzzzz-zzzzz");
    await page.getByRole("button", { name: "Entrar com o código de recuperação" }).click();
    await expect(page.getByText("Código inválido ou já utilizado.")).toBeVisible();
    await expect(campo).toBeFocused();

    await campo.fill("fxtr0aaaa3");
    await expect(campo).toHaveValue("FXTR0AAAA3");
    await page.getByRole("button", { name: "Entrar com o código de recuperação" }).click();
    await page.waitForURL("**/painel");
    const envios = requisicoes.filter((r) => r.url.pathname === "/api/v1/auth/mfa/recuperar");
    expect(JSON.parse(envios.at(-1)?.corpo ?? "{}")).toEqual({ codigo: "FXTR0-AAAA3" });
    expect(envios.at(-1)?.cabecalhos["x-csrf-token"]).toBe(CSRF_FIXTURE);
    // nada do código fica no armazenamento do navegador
    expect(await page.evaluate(() => JSON.stringify({ ...window.localStorage, ...window.sessionStorage }))).not.toMatch(/FXTR0/i);
  });

  test("voltar ao código do aplicativo autenticador", async ({ page }) => {
    await simularApi(page, { mfaPendente: true });
    await page.goto("/verificacao");
    await page.getByRole("button", { name: "Usar código de recuperação" }).click();
    await page.getByRole("button", { name: "Usar o código do aplicativo autenticador" }).click();
    await expect(page.getByLabel("Código de verificação")).toBeFocused();
  });

  test("segurança da conta: alerta com poucos códigos; gerar novos pede a senha e avisa que invalida os anteriores", async ({
    page,
    context,
  }, info) => {
    if (!ehMobile(info)) await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const { requisicoes } = await simularApi(page, { codigosRestantes: 2 });
    await page.goto("/seguranca/mfa");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Verificação em duas etapas ativa");
    const secao = page.getByRole("region", { name: "Códigos de recuperação" });
    await expect(secao.getByText("2 de 10")).toBeVisible();
    await expect(secao.getByText("Restam poucos códigos de recuperação")).toBeVisible();
    await semProblemasDeLayout(page);

    await secao.getByRole("button", { name: "Gerar novos códigos…" }).click();
    const dialogo = page.getByRole("dialog", { name: "Gerar novos códigos de recuperação" });
    await expect(dialogo.getByText("Os códigos anteriores deixarão de valer")).toBeVisible();
    await expect(dialogo.getByLabel("Senha atual")).toBeFocused();
    await dialogo.getByRole("button", { name: "Gerar códigos" }).click();
    await expect(dialogo.getByText("Informe a sua senha atual.")).toBeVisible();
    expect(requisicoes.some((r) => r.metodo === "POST" && r.url.pathname === "/api/v1/auth/mfa/codigos-recuperacao")).toBe(false);

    await dialogo.getByLabel("Senha atual").fill("senha-errada-fixture");
    await dialogo.getByRole("button", { name: "Gerar códigos" }).click();
    await expect(dialogo.getByText("Senha atual incorreta.")).toBeVisible();
    await expect(dialogo.getByLabel("Senha atual")).toHaveValue("");

    await dialogo.getByLabel("Senha atual").fill(SENHA_FIXTURE);
    await dialogo.getByRole("button", { name: "Gerar códigos" }).click();
    await expect(dialogo).toBeHidden();
    const envio = requisicoes.filter((r) => r.metodo === "POST" && r.url.pathname === "/api/v1/auth/mfa/codigos-recuperacao").at(-1);
    expect(JSON.parse(envio?.corpo ?? "{}")).toEqual({ senha_atual: SENHA_FIXTURE });
    expect(envio?.cabecalhos["x-csrf-token"]).toBe(CSRF_FIXTURE);

    const lista = secao.getByRole("list", { name: "Novos códigos de recuperação" });
    await expect(lista.getByRole("listitem")).toHaveText(NOVOS_CODIGOS_FIXTURE);
    await expect(secao.getByText("Guarde estes códigos agora")).toBeVisible();
    await semProblemasDeLayout(page);

    if (!ehMobile(info)) {
      await secao.getByRole("button", { name: "Copiar códigos" }).click();
      await expect(secao.getByText("Copiado.")).toBeVisible();
      // a área de transferência do Windows devolve as quebras de linha como CRLF
      const copiado = await page.evaluate(() => navigator.clipboard.readText());
      expect(copiado.replace(/\r\n/g, "\n")).toBe(NOVOS_CODIGOS_FIXTURE.join("\n"));
    }
    const download = page.waitForEvent("download");
    await secao.getByRole("button", { name: "Baixar .txt" }).click();
    const arquivo = await download;
    expect(arquivo.suggestedFilename()).toBe("virtusgov-codigos-de-recuperacao.txt");
    const conteudo = fs.readFileSync((await arquivo.path()) ?? "", "utf-8");
    expect(conteudo).toContain("Conta: fixture@example.invalid");
    expect(conteudo).toContain(`01. ${NOVOS_CODIGOS_FIXTURE[0]}`);
    expect(conteudo).toContain(`10. ${NOVOS_CODIGOS_FIXTURE[9]}`);

    // concluir exige confirmar que os códigos foram guardados (um clique acidental não os descarta)
    await secao.getByRole("button", { name: "Já guardei os códigos" }).click();
    await expect(lista).toHaveCount(1);
    await expect(secao.getByText("Confirme que copiou ou baixou os códigos antes de concluir.")).toBeVisible();
    await secao.getByLabel(/Copiei ou baixei os códigos/).check();
    // depois de guardar, os códigos somem da tela (exibidos uma única vez)
    await secao.getByRole("button", { name: "Já guardei os códigos" }).click();
    await expect(lista).toHaveCount(0);
    await expect(secao.getByText("10 de 10")).toBeVisible();
    await expect(secao.getByText("Restam poucos códigos de recuperação")).toHaveCount(0);
    expect(await page.evaluate(() => JSON.stringify({ ...window.localStorage, ...window.sessionStorage }))).not.toMatch(/NV0F1/);
  });

  test("segurança da conta: sem códigos gerados, orienta a gerar", async ({ page }) => {
    await simularApi(page, { codigosRestantes: null });
    await page.goto("/seguranca/mfa");
    const secao = page.getByRole("region", { name: "Códigos de recuperação" });
    await expect(secao.getByText("Nenhum código de recuperação gerado")).toBeVisible();
    await secao.getByRole("button", { name: "Gerar códigos de recuperação…" }).click();
    const dialogo = page.getByRole("dialog", { name: "Gerar códigos de recuperação" });
    await expect(dialogo.getByText("Os códigos anteriores deixarão de valer")).toHaveCount(0);
    await dialogo.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialogo).toBeHidden();
    await semProblemasDeLayout(page);
  });
});

test.describe("Códigos de recuperação (API real)", () => {
  exigirCredenciais();

  test("situação dos códigos (leitura) e geração recusada sem MFA ativo (409, nada alterado)", async ({ page }) => {
    const sessao = (await (await page.request.get("/api/v1/sessao")).json()) as {
      csrf_token: string;
      usuario: { mfa_ativo: boolean };
    };
    const status = await page.request.get("/api/v1/auth/mfa/codigos-recuperacao");
    expect(status.status()).toBe(200);
    const corpo = (await status.json()) as { restantes: number; gerados_em: string | null };
    expect(typeof corpo.restantes).toBe("number");
    // só com o MFA inativo: a API recusa antes de conferir a senha (não conta tentativa de senha)
    test.skip(sessao.usuario.mfa_ativo, "Usuário E2E com MFA ativo: a geração real não é exercitada.");
    const geracao = await page.request.post("/api/v1/auth/mfa/codigos-recuperacao", {
      headers: { "X-CSRF-Token": sessao.csrf_token },
      data: { senha_atual: "senha-qualquer-e2e" },
    });
    expect(geracao.status()).toBe(409);
    expect(((await geracao.json()) as { codigo?: string }).codigo).toBe("mfa_inativo");
    // sem MFA, a tela de segurança oferece a ativação (os códigos só existem com o MFA ativo)
    await page.goto("/seguranca/mfa");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ative a verificação em duas etapas");
    await expect(page.getByRole("region", { name: "Códigos de recuperação" })).toHaveCount(0);
    await semProblemasDeLayout(page);
  });
});
