import { expect, test, type Page } from "@playwright/test";

import { filtrosParaParams, validarFiltros } from "../src/lib/filtros-emendas";
import { formatarAnoMes, formatarCnpj, formatarMoeda } from "../src/lib/formatacao";

import { esperarConteudo, excessoHorizontal, exigirCredenciais, violacoesGraves } from "./apoio";
import { json, simularApi } from "./simulada";

/**
 * Filtro por código da emenda, repasses por favorecido (download oficial da CGU) e valores do
 * favorecido sem documento vinculado (ausência, nunca zero). Com a API real, só leitura sobre a
 * emenda piloto 202571100002 (dados reais de GO no banco de desenvolvimento).
 */
const EMENDA_PILOTO = "202571100002";
const RESSALVA = "Valor recebido pelo favorecido segundo a CGU; não é saldo nem crédito conciliado.";

async function semProblemasDeLayout(page: Page) {
  expect(await violacoesGraves(page)).toEqual([]);
  expect(await excessoHorizontal(page)).toBeLessThanOrEqual(0);
}

test.describe("Emendas: código e repasses — regras do cliente (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  test("código completo ou autor+número (8 a 20 algarismos), espaços e pontuação ignorados", () => {
    expect(validarFiltros({ codigo: EMENDA_PILOTO })).toEqual({ filtros: { codigo: EMENDA_PILOTO }, erros: {} });
    expect(validarFiltros({ codigo: " 7110 0002 " }).filtros.codigo).toBe("71100002");
    expect(validarFiltros({ codigo: "2025.7110.0002" }).filtros.codigo).toBe(EMENDA_PILOTO);
    expect(validarFiltros({ codigo: "1234567" }).erros.codigo).toMatch(/202571100002/);
    expect(validarFiltros({ codigo: "2025ABC00002" }).erros.codigo).toMatch(/71100002/);
    expect(validarFiltros({ codigo: "1".repeat(21) }).erros.codigo).toBeTruthy();
    // ordem canônica (URL, API e exportação): o código logo após o exercício
    expect(filtrosParaParams({ uf: "GO", codigo: "71100002", ano: 2025 }).toString()).toBe("ano=2025&codigo=71100002&uf=GO");
  });

  test("competência AAAAMM em pt-BR", () => {
    expect(formatarAnoMes(202511)).toBe("11/2025");
    expect(formatarAnoMes("202501")).toBe("01/2025");
    expect(formatarAnoMes(202513)).toBe("202513");
    expect(formatarAnoMes(null)).toBe("Não informado");
  });
});

// ------------------------------------------------------------------ API simulada

const ID_EMENDA = "00000000-0000-7000-8000-0000000a7101";
const CNPJ_REPASSE = "12ABC34501DE35";
const PROVENIENCIA = { fonte: "CGU — download oficial de emendas (FIXTURE)", coletado_em: "2026-11-24T09:00:00Z", versao: 1 };

function emendaFixture(valoresDoFavorecido: unknown) {
  return {
    id: ID_EMENDA,
    ano: 2025,
    codigo: EMENDA_PILOTO,
    numero: "0002",
    tipo: "Emenda Individual - Transferências com Finalidade Definida (FIXTURE)",
    autor: "Parlamentar FIXTURE",
    localidade_do_gasto: "GOIÁS (UF) (FIXTURE)",
    funcao: "Saúde",
    subfuncao: "Atenção Básica",
    valores_cgu: {
      empenhado: "250000.00",
      liquidado: "250000.00",
      pago: "250000.00",
      restos_inscritos: null,
      restos_cancelados: null,
      restos_pagos: null,
    },
    valores_do_favorecido: valoresDoFavorecido,
    proveniencia: PROVENIENCIA,
  };
}

function detalheFixture(repasses: unknown[]) {
  return {
    ...emendaFixture(null),
    documentos: [],
    valores_por_fase: { empenho: null, liquidacao: null, pagamento: null, documentos: 0 },
    saldo: { credito_bancario_conciliado: null, saldo_municipal: null, observacao: "Pagamento federal não é saldo municipal (FIXTURE)." },
    repasses_por_favorecido: repasses,
    planos_acao_transferegov: [],
  };
}

const REPASSES = [
  {
    ano_mes: 202511,
    favorecido_cnpj: CNPJ_REPASSE,
    favorecido: "FUNDO MUNICIPAL SINTÉTICO (FIXTURE)",
    natureza_juridica: "Fundo Público da Administração Direta Municipal",
    uf: "GO",
    municipio: "MOIPORÁ",
    valor: "125000.50",
    proveniencia: PROVENIENCIA,
  },
  {
    ano_mes: 202507,
    favorecido_cnpj: "11804208000180",
    favorecido: null,
    natureza_juridica: null,
    uf: "GO",
    municipio: null,
    valor: null,
    proveniencia: { fonte: null, coletado_em: null, versao: null },
  },
];

test.describe("Emendas: código e repasses (API simulada)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("filtro por código vai à URL e à API; favorecido só com repasses mostra “Sem documentos vinculados”, nunca zero", async ({
    page,
  }) => {
    const { requisicoes } = await simularApi(page, {
      rotas: {
        "GET /api/v1/emendas": (route, req) =>
          json(route, {
            items: [
              emendaFixture(req.url.searchParams.get("cnpj") ? { documentos: 0, empenho: null, liquidacao: null, pagamento: null } : null),
            ],
            next_cursor: null,
          }),
      },
    });
    await page.goto("/emendas");
    await esperarConteudo(page);
    const codigo = page.getByLabel("Código da emenda");
    await codigo.fill("123");
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page.getByText(/Informe o código completo \(ex\.: 202571100002\)/)).toBeVisible();
    await expect(codigo).toBeFocused();

    await codigo.fill("2025 7110 0002");
    await page.getByLabel("CNPJ do favorecido").fill("12.abc.345/01de-35");
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page).toHaveURL(/codigo=202571100002/);
    await expect(page).toHaveURL(/cnpj=12ABC34501DE35/);
    await expect(page.getByText(`Código da emenda: ${EMENDA_PILOTO}`)).toBeVisible();
    const consulta = requisicoes.filter((r) => r.url.pathname === "/api/v1/emendas").at(-1);
    expect(consulta?.url.searchParams.get("codigo")).toBe(EMENDA_PILOTO);
    expect(consulta?.url.searchParams.get("cnpj")).toBe(CNPJ_REPASSE);

    const linha = page.getByRole("row", { name: new RegExp(EMENDA_PILOTO) });
    await expect(linha.getByText("Sem documentos vinculados")).toHaveCount(3);
    await expect(linha).not.toContainText("R$ 0,00");
    await expect(page.locator("caption")).toContainText("emenda encontrada só pelos repasses ao favorecido");
    await semProblemasDeLayout(page);
  });

  test("detalhe: tabela de repasses por favorecido com mês/ano, BRL, CNPJ, fonte e coleta, e a ressalva", async ({ page }) => {
    await simularApi(page, {
      rotas: { [`GET /api/v1/emendas/${ID_EMENDA}`]: (route) => json(route, detalheFixture(REPASSES)) },
    });
    await page.goto(`/emendas/${ID_EMENDA}`);
    await esperarConteudo(page);
    const secao = page.getByRole("region", { name: "Repasses por favorecido" });
    await expect(secao.getByText(RESSALVA).first()).toBeVisible();
    const tabela = secao.getByRole("table");
    const primeira = tabela.getByRole("row", { name: /FUNDO MUNICIPAL SINTÉTICO/ });
    await expect(primeira).toContainText("11/2025");
    await expect(primeira).toContainText("CNPJ 12.ABC.345/01DE-35");
    await expect(primeira).toContainText("MOIPORÁ — GO");
    await expect(primeira).toContainText("R$ 125.000,50");
    await expect(primeira).toContainText("Coletado em 24/11/2026, 06:00");
    // ausência de valor e de proveniência é dita, não zerada
    const segunda = tabela.getByRole("row", { name: /11\.804\.208\/0001-80/ });
    await expect(segunda).toContainText("07/2025");
    await expect(segunda).toContainText("Não informado");
    await expect(segunda).toContainText("Fonte não informada");
    await expect(segunda).not.toContainText("R$ 0,00");
    // sem documentos vinculados: as fases são ausência de dado
    await expect(page.getByText(/Sem documentos vinculados a esta emenda na base/)).toBeVisible();
    await semProblemasDeLayout(page);
  });

  test("detalhe sem repasses: estado vazio com a ressalva", async ({ page }) => {
    await simularApi(page, {
      rotas: { [`GET /api/v1/emendas/${ID_EMENDA}`]: (route) => json(route, detalheFixture([])) },
    });
    await page.goto(`/emendas/${ID_EMENDA}`);
    await esperarConteudo(page);
    const secao = page.getByRole("region", { name: "Repasses por favorecido" });
    await expect(secao.getByText("Nenhum repasse por favorecido na base")).toBeVisible();
    await expect(secao.getByText(RESSALVA)).toBeVisible();
  });
});

// ------------------------------------------------------------------ API real (somente leitura)

interface RepasseApi {
  ano_mes: number;
  favorecido_cnpj: string;
  favorecido: string | null;
  valor: string | null;
  proveniencia: { fonte: string | null; coletado_em: string | null };
}

interface EmendaApi {
  id: string;
  codigo: string;
  valores_do_favorecido: { documentos: number; empenho: string | null } | null;
}

test.describe("Emendas: código e repasses (API real, somente leitura)", () => {
  exigirCredenciais();

  async function piloto(page: Page): Promise<EmendaApi> {
    const resposta = await page.request.get(`/api/v1/emendas?codigo=${EMENDA_PILOTO}&limit=5`);
    expect(resposta.ok()).toBeTruthy();
    const { items } = (await resposta.json()) as { items: EmendaApi[] };
    const emenda = items.find((e) => e.codigo === EMENDA_PILOTO);
    test.skip(!emenda, `A emenda piloto ${EMENDA_PILOTO} não está no banco de desenvolvimento.`);
    return emenda!;
  }

  test("filtro por código completo e por autor+número encontra a emenda piloto", async ({ page }) => {
    const emenda = await piloto(page);
    const curto = (await (await page.request.get("/api/v1/emendas?codigo=71100002&limit=50")).json()) as { items: EmendaApi[] };
    expect(curto.items.some((e) => e.id === emenda.id)).toBe(true);

    await page.goto(`/emendas?codigo=${EMENDA_PILOTO}`);
    await esperarConteudo(page);
    await expect(page.getByLabel("Código da emenda")).toHaveValue(EMENDA_PILOTO);
    await expect(page.getByText(`Código da emenda: ${EMENDA_PILOTO}`)).toBeVisible();
    await expect(page.getByRole("link", { name: EMENDA_PILOTO })).toHaveAttribute("href", `/emendas/${emenda.id}`);
    await semProblemasDeLayout(page);
  });

  test("detalhe da emenda piloto: repasses reais por favorecido com fonte, coleta e ressalva", async ({ page }) => {
    const emenda = await piloto(page);
    const detalhe = (await (await page.request.get(`/api/v1/emendas/${emenda.id}`)).json()) as {
      repasses_por_favorecido: RepasseApi[];
    };
    const repasses = detalhe.repasses_por_favorecido;
    await page.goto(`/emendas/${emenda.id}`);
    await esperarConteudo(page);
    const secao = page.getByRole("region", { name: "Repasses por favorecido" });
    await expect(secao.getByText(RESSALVA).first()).toBeVisible();
    if (repasses.length === 0) {
      await expect(secao.getByText("Nenhum repasse por favorecido na base")).toBeVisible();
      return;
    }
    const linhas = secao.getByRole("table").locator("tbody tr");
    await expect(linhas).toHaveCount(repasses.length);
    const primeiro = repasses[0]!;
    const linha = linhas.first();
    await expect(linha).toContainText(formatarAnoMes(primeiro.ano_mes));
    await expect(linha).toContainText(`CNPJ ${formatarCnpj(primeiro.favorecido_cnpj)}`);
    await expect(linha).toContainText(formatarMoeda(primeiro.valor).replace(/\s/g, " "));
    if (primeiro.proveniencia.fonte) await expect(linha).toContainText(primeiro.proveniencia.fonte);
    if (primeiro.proveniencia.coletado_em) await expect(linha).toContainText("Coletado em");
    await semProblemasDeLayout(page);
  });

  test("busca por CNPJ que só bate nos repasses: “Sem documentos vinculados”, nunca zero", async ({ page }) => {
    const emenda = await piloto(page);
    const detalhe = (await (await page.request.get(`/api/v1/emendas/${emenda.id}`)).json()) as {
      repasses_por_favorecido: RepasseApi[];
    };
    let alvo: { cnpj: string; emenda: EmendaApi } | null = null;
    for (const cnpj of [...new Set(detalhe.repasses_por_favorecido.map((r) => r.favorecido_cnpj))].slice(0, 5)) {
      const pagina = (await (await page.request.get(`/api/v1/emendas?cnpj=${cnpj}&limit=50`)).json()) as { items: EmendaApi[] };
      const semDocumentos = pagina.items.find((e) => e.valores_do_favorecido?.documentos === 0);
      if (semDocumentos) {
        alvo = { cnpj, emenda: semDocumentos };
        break;
      }
    }
    test.skip(!alvo, "Nenhum favorecido da emenda piloto encontrado só pelos repasses (todos têm documentos).");
    await page.goto(`/emendas?cnpj=${alvo!.cnpj}`);
    await esperarConteudo(page);
    const linha = page.getByRole("row", { name: new RegExp(alvo!.emenda.codigo) }).first();
    await expect(linha.getByText("Sem documentos vinculados").first()).toBeVisible();
    await expect(linha).not.toContainText("R$ 0,00");
  });
});
