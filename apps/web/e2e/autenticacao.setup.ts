import fs from "node:fs";
import path from "node:path";

import { expect, test as setup } from "@playwright/test";

import { CREDENCIAIS, MENSAGEM_SEM_CREDENCIAIS, TEM_CREDENCIAIS } from "./apoio";
import { ARQUIVO_SESSAO } from "./sessao";

/**
 * Login real pela tela, uma única vez (a API limita tentativas por e-mail). A sessão
 * (cookie HttpOnly) é guardada em e2e/.auth/ — fora do Git — e reaproveitada pelos projetos
 * desktop e mobile.
 */
setup("login pela tela com E2E_EMAIL/E2E_SENHA", async ({ page }) => {
  // sem credenciais, grava uma sessão vazia para os projetos dependentes iniciarem e pularem
  fs.mkdirSync(path.dirname(ARQUIVO_SESSAO), { recursive: true });
  if (!TEM_CREDENCIAIS) {
    fs.writeFileSync(ARQUIVO_SESSAO, JSON.stringify({ cookies: [], origins: [] }));
  }
  setup.skip(!TEM_CREDENCIAIS, MENSAGEM_SEM_CREDENCIAIS);

  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(CREDENCIAIS.email);
  await page.getByLabel("Senha", { exact: true }).fill(CREDENCIAIS.senha);
  await page.getByRole("button", { name: "Entrar" }).click();

  await page.waitForURL(/\/(painel|selecionar-organizacao|verificacao|seguranca\/mfa)/);
  const caminho = new URL(page.url()).pathname;
  expect(
    caminho,
    "O usuário E2E exige verificação em duas etapas; use um usuário sem MFA pendente/obrigatório.",
  ).not.toMatch(/verificacao|seguranca\/mfa/);

  if (caminho === "/selecionar-organizacao") {
    await page.getByRole("list", { name: "Organizações disponíveis" }).getByRole("button").first().click();
  }

  await page.waitForURL("**/painel");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.context().storageState({ path: ARQUIVO_SESSAO });
});
