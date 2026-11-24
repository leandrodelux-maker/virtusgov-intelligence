import { expect, test, type Route } from "@playwright/test";

/**
 * Teste com API SIMULADA (page.route): confere apenas que a exportação CSV do radar usa
 * exatamente os filtros aplicados na tela. Os dados abaixo são FIXTURES rotuladas, nunca exibidas
 * como dado real. As demais simulações (módulos 08–13) ficam em e2e/simulada.ts.
 */
test.use({ storageState: { cookies: [], origins: [] } });

const FIXTURE_SESSAO = {
  csrf_token: "fixture-csrf",
  expira_em: null,
  mfa_obrigatorio: false,
  mfa_pendente: false,
  organizacao_ativa: "00000000-0000-7000-8000-00000000f1f0",
  organizacoes: [
    {
      id: "00000000-0000-7000-8000-00000000f1f0",
      nome: "Organização FIXTURE (simulada)",
      papel: "analista",
      tipo: "prefeitura",
    },
  ],
  papel: "analista",
  permissoes: [],
  usuario: {
    admin_plataforma: false,
    email: "fixture@example.invalid",
    id: "00000000-0000-7000-8000-00000000f1f1",
    mfa_ativo: true,
    nome: "Usuária Fixture",
  },
};

function json(route: Route, corpo: unknown, status = 200) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(corpo) });
}

test("exportação CSV usa os filtros atuais da tela (API simulada)", async ({ page }) => {
  const exportacoes: URL[] = [];

  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case "/api/v1/sessao":
        return json(route, FIXTURE_SESSAO);
      case "/api/v1/saude/pronto":
        return json(route, { status: "pronto" });
      case "/api/v1/emendas/exportar":
        exportacoes.push(url);
        return route.fulfill({
          status: 200,
          contentType: "text/csv; charset=utf-8",
          headers: { "Content-Disposition": 'attachment; filename="radar-emendas.csv"' },
          body: "Ano;Código da emenda\n",
        });
      case "/api/v1/emendas":
        return json(route, { items: [], next_cursor: null });
      case "/api/v1/integracoes":
      case "/api/v1/buscas-salvas":
        return json(route, []);
      default:
        return json(route, { title: "Não simulado", status: 404, detail: url.pathname }, 404);
    }
  });

  await page.goto("/emendas?ano=2025&uf=GO&autor=Bancada%20de%20Goi%C3%A1s&acao=2E89");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Emendas parlamentares federais");

  const link = page.getByRole("link", { name: "Exportar CSV" });
  const esperado = { ano: "2025", autor: "Bancada de Goiás", uf: "GO", acao: "2E89" };
  const href = new URL((await link.getAttribute("href")) ?? "", page.url());
  expect(href.pathname).toBe("/api/v1/emendas/exportar");
  expect(Object.fromEntries(href.searchParams)).toEqual(esperado);

  const download = page.waitForEvent("download");
  await link.click();
  expect((await download).suggestedFilename()).toBe("radar-emendas.csv");
  expect(exportacoes).toHaveLength(1);
  expect(Object.fromEntries(exportacoes[0]!.searchParams)).toEqual(esperado);

  // remover um filtro atualiza o link imediatamente
  await page.getByRole("button", { name: "Remover filtro UF do favorecido: GO" }).click();
  await expect(page).not.toHaveURL(/uf=GO/);
  const semUf = new URL((await link.getAttribute("href")) ?? "", page.url());
  expect(Object.fromEntries(semUf.searchParams)).toEqual({
    ano: "2025",
    autor: "Bancada de Goiás",
    acao: "2E89",
  });
});
