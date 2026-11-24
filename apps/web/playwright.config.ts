import { defineConfig } from "@playwright/test";

import { ARQUIVO_SESSAO } from "./e2e/sessao";

/**
 * Testes de ponta a ponta (Playwright). Por padrão rodam contra a aplicação real
 * (Next + API + PostgreSQL de desenvolvimento) em E2E_BASE_URL, com o usuário definido em
 * E2E_EMAIL/E2E_SENHA. Sem credenciais, os testes que dependem da API real são pulados com
 * mensagem explícita. Testes com API simulada no navegador (page.route, fixtures rotuladas em
 * e2e/simulada.ts) trazem "(API simulada)" no nome; os de lógica pura, "(sem navegador)".
 *
 * Navegador: PW_CHANNEL=chrome usa o Google Chrome instalado (os navegadores do Playwright não
 * são baixados por este projeto).
 */
export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  // uma sessão compartilhada e limite de login por e-mail: execução sequencial
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [["list"]],
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    channel: process.env.PW_CHANNEL,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      // login real uma única vez; a sessão é reaproveitada pelos demais projetos
      name: "autenticacao",
      testMatch: /autenticacao\.setup\.ts/,
      use: { viewport: { width: 1440, height: 900 } },
    },
    {
      name: "desktop",
      dependencies: ["autenticacao"],
      use: { viewport: { width: 1440, height: 900 }, storageState: ARQUIVO_SESSAO },
    },
    {
      name: "mobile",
      dependencies: ["autenticacao"],
      use: {
        viewport: { width: 360, height: 780 },
        isMobile: true,
        hasTouch: true,
        storageState: ARQUIVO_SESSAO,
      },
    },
  ],
});
