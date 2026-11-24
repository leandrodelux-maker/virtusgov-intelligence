import { expect, test } from "@playwright/test";

import {
  esperarConteudo,
  excessoHorizontal,
  exigirCredenciais,
  PAGINAS_PRINCIPAIS,
  violacoesGraves,
} from "./apoio";
import { CNPJ_SINTETICO, simularApi, TOKEN_DESCADASTRO_OK, type OpcoesSimulacao } from "./simulada";
import { PUBLICACAO_EM_REVISAO, PUBLICACAO_PUBLICADA, SLUG_FIXTURE } from "./simulada-saas";

test.describe("Acessibilidade e responsividade (API real)", () => {
  exigirCredenciais();

  for (const pagina of PAGINAS_PRINCIPAIS) {
    test(`axe sem violações graves/críticas em ${pagina.caminho}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(pagina.caminho);
      await esperarConteudo(page);
      expect(await violacoesGraves(page)).toEqual([]);
    });

    test(`sem rolagem horizontal em ${pagina.caminho}`, async ({ page }) => {
      await page.goto(pagina.caminho);
      await esperarConteudo(page);
      expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
    });
  }

  test("axe sem violações graves/críticas no tema escuro e com a paleta aberta", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/integracoes");
    await esperarConteudo(page);
    await expect(page.locator("html")).toHaveClass(/(^|\s)dark(\s|$)/);
    expect(await violacoesGraves(page)).toEqual([]);

    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Busca global" })).toBeVisible();
    expect(await violacoesGraves(page)).toEqual([]);
  });
});

/**
 * Páginas novas (compras, fornecedores, fiscal, importações, alertas, relatórios, descadastro,
 * assistente IA, configurações, publicações, portal público, solicitação de acesso e
 * administração SaaS) com a API SIMULADA (fixtures rotuladas): axe WCAG 2.2 AA sem violações
 * graves/críticas e sem rolagem horizontal, nos temas claro e escuro, em 1440 px (desktop) e
 * 360 px (mobile).
 */
const PAGINAS_SIMULADAS: readonly (string | { caminho: string; opcoes: OpcoesSimulacao })[] = [
  "/compras?termo=papel%20a4",
  "/compras/contratacoes",
  `/fornecedores?cnpj=${CNPJ_SINTETICO}`,
  "/fiscal?municipio_ibge=5213400&exercicio=2024&periodo=6",
  "/integracoes/importacoes",
  "/alertas",
  "/alertas?aba=assinaturas",
  "/alertas?aba=entregas",
  "/relatorios?inicio=2026-11-01&fim=2026-11-24",
  `/alertas/descadastrar#token=${TOKEN_DESCADASTRO_OK}`,
  "/assistente",
  { caminho: "/assistente", opcoes: { ia: { habilitada: false, politica_versao: null } } },
  "/assistente?aba=historico",
  "/assistente?aba=configuracao",
  "/configuracoes",
  "/configuracoes?aba=faturas",
  "/configuracoes?aba=marca",
  "/configuracoes?aba=implantacao",
  "/configuracoes?aba=exportacao",
  "/configuracoes?aba=encerramento",
  { caminho: "/configuracoes", opcoes: { papel: "analista" } },
  `/configuracoes/publicacoes?publicacao=${PUBLICACAO_EM_REVISAO}`,
  `/portal/${SLUG_FIXTURE}`,
  `/portal/${SLUG_FIXTURE}/${PUBLICACAO_PUBLICADA}`,
  "/portal/inexistente",
  "/solicitar-acesso",
  { caminho: "/administracao", opcoes: { adminPlataforma: true } },
  { caminho: "/administracao?aba=solicitacoes", opcoes: { adminPlataforma: true } },
  { caminho: "/administracao?aba=planos", opcoes: { adminPlataforma: true } },
  { caminho: "/administracao?aba=operacao", opcoes: { adminPlataforma: true } },
  "/administracao",
];

test.describe("Acessibilidade das páginas novas (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const pagina of PAGINAS_SIMULADAS) {
    const { caminho, opcoes } = typeof pagina === "string" ? { caminho: pagina, opcoes: {} } : pagina;
    const sufixo = typeof pagina === "string" ? "" : ` (${JSON.stringify(opcoes)})`;
    test(`axe e largura em ${caminho}${sufixo}`, async ({ page }) => {
      await simularApi(page, opcoes);
      for (const esquema of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: esquema });
        await page.goto(caminho);
        await esperarConteudo(page);
        expect(await violacoesGraves(page), `tema ${esquema}`).toEqual([]);
        expect(await excessoHorizontal(page), `tema ${esquema}`).toBeLessThanOrEqual(0);
      }
    });
  }
});
