import { expect, test, type Page } from "@playwright/test";

import {
  filtrosPlanosParaParams,
  lerPlanoTrabalho,
  RESSALVAS_PLANO_ACAO,
  rotuloSituacaoFonte,
  validarFiltrosPlanos,
} from "../src/lib/filtros-transferencias";
import { formatarCnpj, formatarMoeda } from "../src/lib/formatacao";

import { esperarConteudo, excessoHorizontal, exigirCredenciais, violacoesGraves } from "./apoio";
import { json, simularApi } from "./simulada";

/**
 * Transferências especiais ("emendas PIX"): planos de ação do Transferegov. Com a API real, só
 * leitura sobre o Município de Moiporá (CNPJ 02321909000177, dados reais de GO no banco dev).
 */
const CNPJ_MOIPORA = "02321909000177";

async function semProblemasDeLayout(page: Page) {
  expect(await violacoesGraves(page)).toEqual([]);
  expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
}

async function conferirRessalvas(page: Page) {
  const ressalvas = page.getByRole("list", { name: "Ressalvas dos planos de ação" }).first();
  for (const r of RESSALVAS_PLANO_ACAO) await expect(ressalvas).toContainText(r);
}

test.describe("Transferências especiais: regras do cliente (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  test("filtros espelham a API: CNPJ (numérico ou alfanumérico), UF, ano e código da emenda", () => {
    expect(validarFiltrosPlanos({ cnpj: "02.321.909/0001-77", uf: "go", ano: "2025", codigo_emenda: "2025 3900 0012" })).toEqual({
      filtros: { cnpj: CNPJ_MOIPORA, uf: "GO", ano: 2025, codigo_emenda: "202539000012" },
      erros: {},
    });
    const erros = validarFiltrosPlanos({ cnpj: "123", uf: "XX", ano: "1800", codigo_emenda: "12" }).erros;
    expect(Object.keys(erros).sort()).toEqual(["ano", "cnpj", "codigo_emenda", "uf"]);
    expect(filtrosPlanosParaParams({ codigo_emenda: "39000018", cnpj: CNPJ_MOIPORA }).toString()).toBe(
      `cnpj=${CNPJ_MOIPORA}&codigo_emenda=39000018`,
    );
  });

  test("plano de trabalho (objeto livre da fonte) lido com tipos conferidos; ausência ≠ zero", () => {
    expect(
      lerPlanoTrabalho({
        situacao_plano_trabalho: "CONCLUIDO_NT_TCU",
        data_inicio_execucao_plano_trabalho: "2024-12-12T00:00:00",
        data_fim_execucao_plano_trabalho: "2027-12-12T00:00:00",
        prazo_execucao_meses_plano_trabalho: 36,
        classificacao_orcamentaria_pt: "146.3.17.15.451",
        campo_desconhecido: "ignorado",
      }),
    ).toEqual({ situacao: "CONCLUIDO_NT_TCU", inicio: "2024-12-12", fim: "2027-12-12", prazoMeses: 36, classificacaoOrcamentaria: "146.3.17.15.451" });
    expect(lerPlanoTrabalho({ prazo_execucao_meses_plano_trabalho: "36", data_inicio_execucao_plano_trabalho: 5 })).toEqual({
      situacao: null,
      inicio: null,
      fim: null,
      prazoMeses: null,
      classificacaoOrcamentaria: null,
    });
    expect(rotuloSituacaoFonte("CONCLUIDO_NT_TCU")).toBe("CONCLUIDO NT TCU");
    // a API serializa Decimal("0E-8") em notação científica: é zero declarado, formatado exato
    expect(formatarMoeda("0E-8")).toBe(formatarMoeda("0.00"));
    expect(formatarMoeda("447750.00000000")).toBe(formatarMoeda("447750.00"));
  });
});

// ------------------------------------------------------------------ API simulada

const PROVENIENCIA = { fonte: "Transferegov — transferências especiais (FIXTURE)", coletado_em: "2026-11-24T08:00:00Z", versao: 2 };
const RESUMO = {
  plano_id: 99001,
  codigo: "09032026-099001",
  ano: 2026,
  codigo_emenda: "202639000018",
  parlamentar: "PARLAMENTAR FIXTURE",
  beneficiario_cnpj: CNPJ_MOIPORA,
  beneficiario: "MUNICÍPIO FIXTURE",
  uf: "GO",
  situacao: "CIENTE",
  custeio: "0E-8",
  investimento: "447750.00",
  proveniencia: PROVENIENCIA,
};
const DETALHE = {
  ...RESUMO,
  modalidade: "Especial",
  programacao_orcamentaria: null,
  motivo_impedimento: null,
  plano_trabalho: {
    situacao_plano_trabalho: "APROVADO",
    data_inicio_execucao_plano_trabalho: "2026-03-01T00:00:00",
    data_fim_execucao_plano_trabalho: "2028-02-29T00:00:00",
    prazo_execucao_meses_plano_trabalho: 24,
    classificacao_orcamentaria_pt: "Órgão: 03 - PREFEITURA FIXTURE\nFunção: 26 - TRANSPORTE",
  },
  executores: [
    {
      cnpj: CNPJ_MOIPORA,
      nome: "MUNICÍPIO FIXTURE",
      objeto: "Aquisição de um caminhão-pipa (FIXTURE).",
      custeio: "0.00",
      investimento: "447750.00",
      metas: [
        {
          sequencial: 1,
          nome: "Meta 1",
          descricao: "Caminhão-pipa 9.000 litros (FIXTURE)",
          unidade: "UN",
          quantidade: "1.00000000",
          meses: 24,
          custeio_emenda: "0E-8",
          investimento_emenda: "447750.00000000",
        },
      ],
    },
  ],
};

test.describe("Transferências especiais (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("consulta com filtros na URL e na API, carregar mais pelo cursor e detalhe com metas em BRL", async ({ page }) => {
    const { requisicoes } = await simularApi(page, {
      rotas: {
        "GET /api/v1/transferencias-especiais": (route, req) =>
          json(
            route,
            req.url.searchParams.get("apos")
              ? { items: [{ ...RESUMO, plano_id: 98001, codigo: "09032025-098001", ano: 2025 }], next_cursor: null }
              : { items: [RESUMO], next_cursor: 99001 },
          ),
        "GET /api/v1/transferencias-especiais/99001": (route) => json(route, DETALHE),
      },
    });
    await page.goto("/transferencias-especiais");
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Transferências especiais (emendas PIX)");
    await conferirRessalvas(page);
    await page.getByLabel("CNPJ do beneficiário").fill("123");
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page.getByText(/O CNPJ deve ter 14 caracteres/)).toBeVisible();
    await page.getByLabel("CNPJ do beneficiário").fill("02.321.909/0001-77");
    await page.getByLabel("UF", { exact: true }).selectOption("GO");
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page).toHaveURL(new RegExp(`cnpj=${CNPJ_MOIPORA}&uf=GO`));
    const consulta = requisicoes.filter((r) => r.url.pathname === "/api/v1/transferencias-especiais").at(-1);
    expect(consulta?.url.searchParams.get("cnpj")).toBe(CNPJ_MOIPORA);
    expect(consulta?.url.searchParams.get("uf")).toBe("GO");

    const tabela = page.getByRole("table");
    const linha = tabela.getByRole("row", { name: /09032026-099001/ });
    await expect(linha).toContainText("CNPJ 02.321.909/0001-77 · GO");
    await expect(linha).toContainText("R$ 0,00");
    await expect(linha).toContainText("R$ 447.750,00");
    await expect(linha).toContainText("Coletado em 24/11/2026, 05:00 · versão 2");
    await semProblemasDeLayout(page);

    await page.getByRole("button", { name: "Carregar mais (50 por vez)" }).click();
    await expect(tabela.locator("tbody tr")).toHaveCount(2);
    expect(requisicoes.filter((r) => r.url.pathname === "/api/v1/transferencias-especiais").at(-1)?.url.searchParams.get("apos")).toBe(
      "99001",
    );
    await expect(page.getByText("Fim da lista.")).toBeVisible();

    await linha.getByRole("link", { name: "09032026-099001" }).click();
    await expect(page).toHaveURL(/\/transferencias-especiais\/99001$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Plano de ação 09032026-099001");
    await conferirRessalvas(page);
    await expect(page.getByText(/Coletado em/).first()).toBeVisible();
    await expect(page.getByText("Versão do registro: 2", { exact: false })).toBeVisible();
    const executor = page.getByRole("article", { name: "MUNICÍPIO FIXTURE" });
    await expect(executor).toContainText("Aquisição de um caminhão-pipa (FIXTURE).");
    const meta = executor.getByRole("row", { name: /Meta 1/ });
    await expect(meta).toContainText("1 UN");
    await expect(meta).toContainText("24 meses");
    await expect(meta).toContainText("R$ 447.750,00");
    await expect(page.getByText("01/03/2026")).toBeVisible();
    await expect(page.getByText("24 meses").first()).toBeVisible();
    await semProblemasDeLayout(page);
  });

  test("plano inexistente ou identificador inválido: página “não encontrado” sem chamar a API à toa", async ({ page }) => {
    const { requisicoes } = await simularApi(page, {
      rotas: {
        "GET /api/v1/transferencias-especiais/12345": (route) =>
          json(route, { type: "about:blank", title: "Erro", status: 404, detail: "Plano de ação não encontrado na base consolidada." }, 404),
      },
    });
    await page.goto("/transferencias-especiais/12345");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Plano de ação não encontrado");
    const antes = requisicoes.length;
    await page.goto("/transferencias-especiais/abc");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Plano de ação não encontrado");
    expect(requisicoes.slice(antes).some((r) => r.url.pathname.startsWith("/api/v1/transferencias-especiais/"))).toBe(false);
  });
});

// ------------------------------------------------------------------ API real (somente leitura)

interface PlanoApi {
  plano_id: number;
  codigo: string | null;
  codigo_emenda: string | null;
  beneficiario_cnpj: string | null;
  investimento: string | null;
}

test.describe("Transferências especiais (API real, somente leitura)", () => {
  exigirCredenciais();

  test("busca pelo CNPJ de Moiporá e abre um plano de ação real com objeto, metas, fonte e ressalvas", async ({ page }) => {
    const resposta = await page.request.get(`/api/v1/transferencias-especiais?cnpj=${CNPJ_MOIPORA}&limit=50`);
    expect(resposta.ok()).toBeTruthy();
    const { items } = (await resposta.json()) as { items: PlanoApi[] };
    test.skip(items.length === 0, "Nenhum plano de ação de Moiporá no banco de desenvolvimento.");

    await page.goto("/transferencias-especiais");
    await esperarConteudo(page);
    await page.getByLabel("CNPJ do beneficiário").fill(formatarCnpj(CNPJ_MOIPORA));
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page).toHaveURL(new RegExp(`cnpj=${CNPJ_MOIPORA}`));
    const linhas = page.getByRole("table").locator("tbody tr");
    await expect(linhas).toHaveCount(items.length);
    await conferirRessalvas(page);
    await semProblemasDeLayout(page);

    const plano = items[0]!;
    const rotulo = plano.codigo ?? `Plano ${plano.plano_id}`;
    await page.getByRole("link", { name: rotulo, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/transferencias-especiais/${plano.plano_id}$`));
    await esperarConteudo(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Plano de ação ${rotulo}`);
    await conferirRessalvas(page);
    await expect(page.getByText(/Versão do registro:/)).toBeVisible();
    const detalhe = (await (await page.request.get(`/api/v1/transferencias-especiais/${plano.plano_id}`)).json()) as {
      investimento: string | null;
      executores: { nome: string | null; objeto: string | null; metas: unknown[] }[];
    };
    await expect(page.getByRole("region", { name: "Valores do plano" })).toContainText(formatarMoeda(detalhe.investimento).replace(/\s/g, " "));
    const executor = detalhe.executores[0];
    if (executor) {
      const cartao = page.getByRole("article", { name: executor.nome ?? "Executor sem nome informado" }).first();
      if (executor.objeto) await expect(cartao).toContainText(executor.objeto.trim().slice(0, 40));
      if (executor.metas.length > 0) await expect(cartao.getByRole("table")).toBeVisible();
    }
    await semProblemasDeLayout(page);
  });

  test("detalhe da emenda mostra os planos de ação com o mesmo código", async ({ page }) => {
    const { items } = (await (await page.request.get(`/api/v1/transferencias-especiais?cnpj=${CNPJ_MOIPORA}&limit=50`)).json()) as {
      items: PlanoApi[];
    };
    let alvo: { emendaId: string; plano: PlanoApi } | null = null;
    for (const plano of items.filter((p) => p.codigo_emenda).slice(0, 5)) {
      const emendas = (await (await page.request.get(`/api/v1/emendas?codigo=${plano.codigo_emenda}&limit=5`)).json()) as {
        items: { id: string; codigo: string }[];
      };
      const emenda = emendas.items.find((e) => e.codigo === plano.codigo_emenda);
      if (emenda) {
        alvo = { emendaId: emenda.id, plano };
        break;
      }
    }
    test.skip(!alvo, "Nenhuma emenda da base com o código de um plano de Moiporá.");
    await page.goto(`/emendas/${alvo!.emendaId}`);
    await esperarConteudo(page);
    const secao = page.getByRole("region", { name: "Plano de ação (Transferegov)" });
    const link = secao.getByRole("link", { name: alvo!.plano.codigo ?? `Plano ${alvo!.plano.plano_id}`, exact: true });
    await expect(link).toHaveAttribute("href", `/transferencias-especiais/${alvo!.plano.plano_id}`);
    await conferirRessalvas(page);
    await semProblemasDeLayout(page);
  });
});
