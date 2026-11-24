import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

/** Credenciais de um usuário real do ambiente de desenvolvimento (nunca versionadas). */
export const CREDENCIAIS = {
  email: process.env.E2E_EMAIL ?? "",
  senha: process.env.E2E_SENHA ?? "",
};

export const TEM_CREDENCIAIS = Boolean(CREDENCIAIS.email && CREDENCIAIS.senha);

export const MENSAGEM_SEM_CREDENCIAIS =
  "E2E_EMAIL e E2E_SENHA não definidos: defina as credenciais de um usuário real do ambiente " +
  "de desenvolvimento (sem MFA pendente) para executar os testes com API e banco reais.";

/** Pula o teste (ou o arquivo) quando não há credenciais para a API real. */
export function exigirCredenciais() {
  test.skip(!TEM_CREDENCIAIS, MENSAGEM_SEM_CREDENCIAIS);
}

export function ehMobile(testInfo: TestInfo): boolean {
  return testInfo.project.name === "mobile";
}

/** Páginas implementadas no shell: rótulo da navegação, rota e título (h1) esperado. */
export const PAGINAS_PRINCIPAIS = [
  { rotulo: "Visão geral", caminho: "/painel" },
  { rotulo: "Radar de emendas", caminho: "/emendas", titulo: "Emendas parlamentares federais" },
  {
    rotulo: "Transferências especiais",
    caminho: "/transferencias-especiais",
    titulo: "Transferências especiais (emendas PIX)",
  },
  { rotulo: "Convênios", caminho: "/convenios", titulo: "Convênios e instrumentos" },
  { rotulo: "Compras e preços", caminho: "/compras", titulo: "Pesquisa de preços" },
  { rotulo: "Fornecedores", caminho: "/fornecedores", titulo: "Sanções de fornecedores por CNPJ" },
  { rotulo: "Inteligência fiscal", caminho: "/fiscal", titulo: "Execução orçamentária (RREO)" },
  { rotulo: "Municípios", caminho: "/municipios", titulo: "Municípios brasileiros" },
  { rotulo: "Dossiês", caminho: "/dossies", titulo: "Dossiês de recursos" },
  { rotulo: "Alertas", caminho: "/alertas", titulo: "Alertas" },
  { rotulo: "Assistente IA", caminho: "/assistente", titulo: "Assistente IA documental" },
  { rotulo: "Relatórios", caminho: "/relatorios", titulo: "Relatório de alertas por período" },
  { rotulo: "Configurações", caminho: "/configuracoes", titulo: "Configurações da organização" },
  {
    rotulo: "Central de integrações",
    caminho: "/integracoes",
    titulo: "Central de integrações",
  },
] as const;

/** Módulos futuros: aparecem desabilitados, com "Em breve". */
export const MODULOS_FUTUROS = ["Planos de trabalho"] as const;

/**
 * Devolve a navegação principal visível: a barra lateral no desktop ou a gaveta (aberta aqui)
 * no celular.
 */
export async function abrirNavegacao(page: Page) {
  const botaoMenu = page.getByRole("button", { name: "Abrir menu de navegação" });
  if (await botaoMenu.isVisible()) {
    await botaoMenu.click();
    const gaveta = page.getByRole("dialog", { name: "Menu de navegação" });
    await expect(gaveta).toBeVisible();
    return gaveta.getByRole("navigation", { name: "Navegação principal" });
  }
  return page.getByRole("navigation", { name: "Navegação principal" });
}

/** Espera o shell autenticado (cabeçalho e h1 da página). */
export async function esperarPagina(page: Page) {
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Diferença entre a largura do documento e a da janela (> 0 = rolagem horizontal). */
export async function excessoHorizontal(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

const TAGS_WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Violações axe de impacto "serious" ou "critical" na página atual (WCAG 2.2 AA). */
export async function violacoesGraves(page: Page) {
  const resultado = await new AxeBuilder({ page }).withTags(TAGS_WCAG).analyze();
  return resultado.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => ({
      regra: v.id,
      impacto: v.impact,
      descricao: v.help,
      alvos: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
    }));
}

/** Espera o conteúdo assíncrono assentar (sem esqueletos de carregamento visíveis). */
export async function esperarConteudo(page: Page) {
  await esperarPagina(page);
  await expect(
    page.locator('main [role="status"] .sr-only', { hasText: /^Carregando/ }),
  ).toHaveCount(0);
}
