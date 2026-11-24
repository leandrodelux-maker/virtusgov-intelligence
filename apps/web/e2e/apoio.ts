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
  { rotulo: "Municípios", caminho: "/municipios", titulo: "Municípios brasileiros" },
  {
    rotulo: "Central de integrações",
    caminho: "/integracoes",
    titulo: "Central de integrações",
  },
] as const;

/** Módulos futuros: aparecem desabilitados, com "Em breve". */
export const MODULOS_FUTUROS = [
  "Transferências",
  "Convênios",
  "Compras e preços",
  "Fornecedores",
  "Inteligência fiscal",
  "Dossiês",
  "Planos de trabalho",
  "Alertas",
  "Assistente IA",
  "Relatórios",
  "Configurações",
] as const;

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
