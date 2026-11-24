import type { Page, Route } from "@playwright/test";

import { validarCnpj } from "../src/lib/cnpj";

import { criarSimulacaoSaas, ID_USUARIO_FIXTURE, SLUG_FIXTURE, type OpcoesSaas } from "./simulada-saas";

/**
 * API SIMULADA no navegador (page.route) para os testes "(API simulada)": só exercita a
 * interface. TODOS os dados abaixo são FIXTURES rotuladas ("FIXTURE"/"SINTÉTICO") — nunca
 * exibidas como dado real e nunca usadas fora dos testes. Textos de metodologia, ressalvas e
 * mensagens de erro reproduzem os do backend (apps/api) para conferir a exibição.
 * Os valores fiscais vêm da resposta REAL do SICONFI arquivada em
 * apps/api/tests/fixtures/siconfi (Moiporá, RREO 2024, 6º bimestre), aqui como fixture.
 */
export const ORG_FIXTURE = "00000000-0000-7000-8000-00000000f1f0";
export const CSRF_FIXTURE = "fixture-csrf";
/** CNPJ SINTÉTICO com dígitos verificadores válidos (não corresponde a registro verificado). */
export const CNPJ_SINTETICO = "99999999000191";
/** CNPJ da organização fixture (caso piloto de FONTES.md: FMS Moiporá). */
export const CNPJ_ORGANIZACAO = "11804208000180";

/** Permissões por papel como em core.role_permissions (migrações 0002, 0012, 0013 e 0014). */
const PERMISSOES = {
  admin_org: [
    "alertas.receber",
    "auditoria.ler",
    "buscas.gerenciar",
    "convites.gerenciar",
    "dados.ler",
    "ia.configurar",
    "ia.revisar",
    "ia.usar",
    "membros.gerenciar",
    "membros.ler",
    "organizacao.administrar",
    "organizacao.ler",
    "portal.aprovar",
    "portal.publicar",
  ],
  analista: ["alertas.receber", "buscas.gerenciar", "dados.ler", "ia.usar", "organizacao.ler", "portal.publicar"],
  leitor: ["alertas.receber", "dados.ler", "organizacao.ler"],
} as const;
export type PapelFixture = keyof typeof PERMISSOES;

export function sessaoFixture(papel: PapelFixture = "admin_org", adminPlataforma = false) {
  return {
    csrf_token: CSRF_FIXTURE,
    expira_em: null,
    mfa_obrigatorio: false,
    mfa_pendente: false,
    organizacao_ativa: ORG_FIXTURE,
    organizacoes: [{ id: ORG_FIXTURE, nome: "Organização FIXTURE (simulada)", slug: SLUG_FIXTURE, papel, tipo: "prefeitura" }],
    papel,
    permissoes: [...PERMISSOES[papel]],
    usuario: {
      admin_plataforma: adminPlataforma,
      email: "fixture@example.invalid",
      id: ID_USUARIO_FIXTURE,
      mfa_ativo: true,
      nome: "Usuária Fixture",
    },
  };
}

const VISAO_GERAL = {
  organizacao: {
    id: ORG_FIXTURE,
    nome: "Organização FIXTURE (simulada)",
    tipo: "prefeitura",
    cnpj: CNPJ_ORGANIZACAO,
    municipio: { codigo_ibge: "5213400", nome: "Moiporá", uf: "GO" },
  },
  dados_publicos: { ufs: 27, municipios: 5571, emendas: 0, documentos_financeiros: 0 },
  fontes: { total: 8, ativas: 3, nao_verificadas: 5, ultima_sincronizacao: "2026-11-24T06:00:00Z" },
  emendas_da_organizacao: {
    disponivel: true,
    motivo: null,
    emendas: 0,
    documentos: 0,
    empenhado: null,
    liquidado: null,
    pago: null,
  },
};

function fonte(codigo: string, nome: string, status: string, ultima: string | null, autenticacao = "nenhuma") {
  return {
    codigo,
    nome,
    orgao: "Órgão FIXTURE",
    documentacao: "https://example.invalid/documentacao",
    autenticacao,
    status,
    contrato_verificado_em: status === "ativo" ? "2026-11-24T03:00:00Z" : null,
    sincronizacao_disponivel: false,
    ultima_sincronizacao_sucesso: ultima,
    ultima_execucao: null,
    observacoes: "FIXTURE",
  };
}

export const INTEGRACOES = [
  fonte("pncp.consulta", "PNCP — API de consulta (FIXTURE)", "ativo", "2026-11-24T05:00:00Z"),
  fonte("siconfi", "SICONFI — Tesouro Nacional (FIXTURE)", "ativo", "2026-11-24T04:00:00Z"),
  fonte("cgu.api", "CGU — API do Portal da Transparência (FIXTURE)", "nao_verificado", null, "chave_api"),
  fonte("goias.sislog", "SISLOG — EmendasGO (FIXTURE)", "nao_verificado", null, "importacao_manual"),
  fonte("goias.dados_abertos", "Goiás — Dados Abertos (FIXTURE)", "nao_verificado", null),
  fonte("fns", "Fundo Nacional de Saúde (FIXTURE)", "nao_verificado", null),
  fonte("investsus", "InvestSUS (FIXTURE)", "nao_verificado", null, "importacao_manual"),
];

// ------------------------------------------------------------------ compras (PNCP)

const METODOLOGIA =
  "Amostra: itens do PNCP cuja descrição normalizada contém todos os termos pesquisados, no recorte de UF/município/período/modalidade informado. Quartis por interpolação linear; outliers fora de [Q1 - 1,5·IQR, Q3 + 1,5·IQR] excluídos (somente com 4+ valores). Amostras com menos de 3 valores são insuficientes.";
const RESSALVAS_PRECOS = [
  "Subsídio para pesquisa de preços: não substitui a pesquisa formal exigida pela legislação e pelas normas do órgão.",
  "Valores unitários ESTIMADOS informados no PNCP; não são preços contratados nem homologados.",
  "Itens com orçamento sigiloso ou sem valor informado não compõem a amostra.",
  "Unidades diferentes nunca são misturadas: cada unidade forma um grupo próprio.",
];

function item(n: number, valor: string, unidade: string, outlier: string | null = null) {
  return {
    numero_controle_pncp: `FIXTURE-1-${String(n).padStart(6, "0")}/2025`,
    item: 1,
    descricao: `PAPEL SULFITE A4 75 G/M² (FIXTURE ${n})`,
    unidade_original: unidade === "resma" ? "RESMA" : "PCT",
    quantidade: "100.0000",
    valor_unitario: valor,
    orgao: `Prefeitura FIXTURE ${n}`,
    municipio_ibge: "5213400",
    uf: "GO",
    modalidade: "Pregão - Eletrônico",
    publicado_em: "2025-03-10T13:00:00Z",
    outlier,
  };
}

/** Estatísticas calculadas à mão com a metodologia da API (fixture coerente). */
export const PESQUISA_FIXTURE = {
  parametros: { termo: "papel a4" },
  metodologia: METODOLOGIA,
  ressalvas: RESSALVAS_PRECOS,
  dados_ate: "2026-11-24T05:00:00Z",
  grupos: [
    {
      unidade: "resma",
      total: 6,
      mantidos: 5,
      suficiente: true,
      estatisticas: {
        n: 5,
        minimo: "21.9000",
        maximo: "25.5000",
        media: "23.5200",
        mediana: "23.4000",
        q1: "22.8000",
        q3: "24.0000",
      },
      alertas: [],
      amostra: [
        item(1, "21.9000", "resma"),
        item(2, "22.8000", "resma"),
        item(3, "23.4000", "resma"),
        item(4, "24.0000", "resma"),
        item(5, "25.5000", "resma"),
        item(6, "89.9000", "resma", "acima do limite superior 28.3875 (Q3 + 1,5·IQR)"),
      ],
    },
    {
      unidade: "pacote",
      total: 2,
      mantidos: 2,
      suficiente: false,
      estatisticas: {
        n: 2,
        minimo: "30.0000",
        maximo: "34.0000",
        media: "32.0000",
        mediana: "32.0000",
        q1: "31.0000",
        q3: "33.0000",
      },
      alertas: ["Amostra insuficiente (2 valor(es)); estatísticas apenas informativas."],
      amostra: [item(7, "30.0000", "pacote"), item(8, "34.0000", "pacote")],
    },
  ],
};

export const CONTRATACOES_FIXTURE = [
  {
    numero_controle_pncp: "FIXTURE-1-000101/2025",
    ano: 2025,
    numero: "12",
    orgao: "Prefeitura FIXTURE A",
    municipio_ibge: "5213400",
    uf: "GO",
    modalidade: "Pregão - Eletrônico",
    situacao: "Divulgada no PNCP",
    objeto: "Aquisição de material de expediente (FIXTURE)",
    valor_estimado: "15230.50",
    valor_homologado: null,
    publicado_em: "2025-03-10T13:00:00Z",
    itens: 4,
  },
  {
    numero_controle_pncp: "FIXTURE-1-000102/2025",
    ano: 2025,
    numero: null,
    orgao: "Fundo Municipal FIXTURE B",
    municipio_ibge: "5213400",
    uf: "GO",
    modalidade: "Dispensa",
    situacao: null,
    objeto: null,
    valor_estimado: null,
    valor_homologado: "9800.00",
    publicado_em: null,
    itens: 0,
  },
];

// ------------------------------------------------------------------ fornecedores

const RESSALVAS_SANCOES = [
  "Ausência de registros NÃO equivale a certidão negativa nem a declaração de idoneidade.",
  "Cobertura limitada aos cadastros CEIS, CNEP e CEPIM publicados pela CGU na data da consulta.",
  "Vínculo exclusivamente pelo CNPJ consultado; registros de homônimos não são considerados.",
  "Conferência humana obrigatória na fonte oficial antes de qualquer decisão administrativa.",
];

export function comprovanteFixture(cnpj: string) {
  const base = {
    cnpj,
    fonte: "CGU — API do Portal da Transparência (CEIS, CNEP, CEPIM)",
    ressalvas: RESSALVAS_SANCOES,
  };
  if (cnpj !== CNPJ_SINTETICO) {
    return {
      ...base,
      nome_registrado: cnpj === CNPJ_ORGANIZACAO ? "FUNDO MUNICIPAL DE SAÚDE (FIXTURE)" : null,
      consulta: null,
      cadastros_consultados: [],
      sancoes: [],
      resultado: "Nenhuma consulta realizada para este CNPJ; não há informação a declarar.",
    };
  }
  return {
    ...base,
    nome_registrado: "EMPRESA SINTÉTICA LTDA (FIXTURE)",
    consulta: {
      status: "sucesso",
      iniciada_em: "2026-11-24T09:00:00Z",
      concluida_em: "2026-11-24T09:00:05Z",
      erro: null,
    },
    cadastros_consultados: ["CEIS", "CNEP", "CEPIM"],
    sancoes: [
      {
        cadastro: "CEIS",
        tipo: "Impedimento de licitar (FIXTURE)",
        situacao: "vigente",
        inicio: "2025-01-15",
        fim: "2027-01-15",
        orgao_sancionador: "Órgão Sancionador FIXTURE",
        uf_orgao: "GO",
        fundamentacao: "Fundamentação FIXTURE",
        processo: "FIXTURE-0001/2025",
        valor_multa: null,
        motivo: null,
        link_publicacao: "https://example.invalid/publicacao",
      },
      {
        cadastro: "CNEP",
        tipo: "Multa (FIXTURE)",
        situacao: "encerrada",
        inicio: "2020-05-01",
        fim: "2021-05-01",
        orgao_sancionador: null,
        uf_orgao: null,
        fundamentacao: null,
        processo: null,
        valor_multa: "12500.00",
        motivo: "Motivo FIXTURE",
        link_publicacao: null,
      },
    ],
    resultado: "2 registro(s) encontrado(s) nos cadastros consultados.",
  };
}

// ------------------------------------------------------------------ fiscal (SICONFI)

function obs(conta: string, codigo: string, coluna: string, valor: string | null, perCapita: string | null, motivo: string | null) {
  return {
    exercicio: 2024,
    periodo: 6,
    anexo: "RREO-Anexo 01",
    coluna,
    conta_codigo: codigo,
    conta,
    unidade: coluna.includes("%") ? "percentual" : "BRL",
    valor,
    populacao: 1701,
    per_capita: perCapita,
    motivo_sem_per_capita: motivo,
  };
}

export const RREO_FIXTURE = {
  municipio_ibge: "5213400",
  formula:
    "Per capita = valor em R$ ÷ população informada pelo SICONFI para o mesmo exercício (arredondamento bancário, 2 casas). Percentuais não admitem per capita.",
  fonte: "SICONFI — Tesouro Nacional",
  coletado_em: "2026-11-24T04:00:00Z",
  observacoes: [
    obs("RECEITAS (EXCETO INTRA-ORÇAMENTÁRIAS) (I)", "ReceitasExcetoIntraOrcamentarias", "PREVISÃO INICIAL", "25700000", "15108.76", null),
    obs("RECEITAS (EXCETO INTRA-ORÇAMENTÁRIAS) (I)", "ReceitasExcetoIntraOrcamentarias", "% (b/a)", "20.68", null, "unidade percentual"),
    obs("RECEITAS CORRENTES", "ReceitasCorrentes", "PREVISÃO INICIAL", null, null, "valor não informado"),
  ],
  entregas: [
    {
      entregavel: "Relatório Resumido de Execução Orçamentária",
      periodo: 6,
      instituicao: "Prefeitura Municipal de Moiporá - GO",
      status: null,
      data_status: "2025-01-28T12:00:00Z",
    },
  ],
};

// ------------------------------------------------------------------ alertas

export const TIPOS_ALERTA = [
  { codigo: "emenda.documento", descricao: "Documento financeiro de emenda (empenho, liquidação ou pagamento)", fonte: "cgu.api" },
  { codigo: "sancao.registro", descricao: "Registro em cadastro de sanções (CEIS, CNEP, CEPIM) por CNPJ", fonte: "cgu.api" },
  { codigo: "convenio.registro", descricao: "Convênio novo ou alterado", fonte: "cgu.api" },
  { codigo: "convenio.vigencia", descricao: "Fim de vigência de convênio em até 60 dias", fonte: "cgu.api" },
  { codigo: "pncp.contratacao", descricao: "Contratação publicada no PNCP", fonte: "pncp.consulta" },
];

export const SHA_EVENTO = "ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12";

export const EVENTOS_FIXTURE = [
  {
    id: "00000000-0000-7000-8000-0000000e0001",
    tipo: "pncp.contratacao",
    mudanca: "novo",
    titulo: "Contratação no PNCP: Aquisição de material de expediente (FIXTURE)",
    detalhes: {
      numero_controle: "FIXTURE-1-000101/2025",
      orgao: "Prefeitura FIXTURE A",
      valor_estimado: "15230.50",
      publicado_em: "2025-03-10T13:00:00Z",
    },
    municipio_ibge: "5213400",
    sujeito: "FIXTURE-1-000101/2025",
    link_oficial: null,
    data_referencia: "2025-03-10",
    detectado_em: "2026-11-24T06:10:00Z",
    fonte_codigo: "pncp.consulta",
    fonte_nome: "PNCP — API de consulta (FIXTURE)",
    verificacao: { registro_id: "00000000-0000-7000-8000-0000000f0001", versao: 1, sha256: SHA_EVENTO },
  },
];

// ------------------------------------------------------------------ MFA: códigos de recuperação

/** Senha da sessão simulada (SINTÉTICA): aceita para gerar novos códigos de recuperação. */
export const SENHA_FIXTURE = "senha-sintetica-fixture-0001";
/** Códigos de recuperação SINTÉTICOS válidos na sessão simulada (alfabeto Crockford). */
export const CODIGOS_RECUPERACAO_FIXTURE = Array.from({ length: 10 }, (_, i) => `FXTR0-AAAA${i}`);
/** Os 10 códigos devolvidos ao gerar novos (SINTÉTICOS). */
export const NOVOS_CODIGOS_FIXTURE = Array.from({ length: 10 }, (_, i) => `NV0F1-XT0R${i}`);

/** Mesma normalização do backend (recuperacao.normalizar): sem hífen/espaço, maiúsculas, O/I/L → 0/1/1. */
function normalizarCodigoSimulado(valor: string): string {
  return valor.replace(/[\s-]/g, "").toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1");
}

export const TOKEN_DESCADASTRO_OK = "a".repeat(64);
export const TOKEN_DESCADASTRO_INVALIDO = "b".repeat(64);
export const TOKEN_DESCADASTRO_LIMITE = "c".repeat(64);

// ------------------------------------------------------------------ roteador

export interface RequisicaoRegistrada {
  metodo: string;
  url: URL;
  corpo: string | null;
  cabecalhos: Record<string, string>;
}

type Tratador = (route: Route, req: RequisicaoRegistrada) => Promise<void> | void;

export interface OpcoesSimulacao {
  papel?: PapelFixture;
  /** Usuário administrador da plataforma (área /administracao). */
  adminPlataforma?: boolean;
  /** Estado inicial do assistente IA na organização fixture. */
  ia?: OpcoesSaas["ia"];
  /** O download imediato da exportação responde 413 `exportacao_grande`. */
  exportacaoGrande?: boolean;
  /** Sessão aguardando o segundo fator (tela /verificacao). */
  mfaPendente?: boolean;
  /** Códigos de recuperação restantes; null = nunca gerados (padrão: 10). */
  codigosRestantes?: number | null;
  /** Tratadores extras, avaliados antes dos padrões: chave "MÉTODO /caminho" (exata). */
  rotas?: Record<string, Tratador>;
}

export function json(route: Route, corpo: unknown, status = 200, cabecalhos: Record<string, string> = {}) {
  return route.fulfill({
    status,
    contentType: status >= 400 ? "application/problem+json" : "application/json",
    headers: cabecalhos,
    body: corpo === undefined ? "" : JSON.stringify(corpo),
  });
}

export function problema(route: Route, status: number, detail: string, codigo?: string, cabecalhos: Record<string, string> = {}) {
  return json(route, { type: "about:blank", title: "Erro", status, detail, codigo }, status, cabecalhos);
}

const CAMPOS_MODELO: Record<string, Record<string, { tipo: string; obrigatorio: boolean }>> = {
  repasses_fns: {
    cnpj_beneficiario: { tipo: "cnpj", obrigatorio: true },
    competencia: { tipo: "texto", obrigatorio: true },
    bloco: { tipo: "texto", obrigatorio: false },
    acao: { tipo: "texto", obrigatorio: false },
    valor: { tipo: "valor", obrigatorio: true },
    data_pagamento: { tipo: "data", obrigatorio: false },
    documento: { tipo: "texto", obrigatorio: false },
  },
};

interface LoteSimulado {
  lote: Record<string, unknown> & { id: string; status: string; erros: number; duplicadas: number; linhas: number };
  linhas: Record<string, string>[];
  problemas: unknown[];
}

/**
 * Instala a API simulada na página. Devolve as requisições registradas (método, URL, corpo e
 * cabeçalhos) para conferir parâmetros, corpo e CSRF.
 */
export async function simularApi(page: Page, opcoes: OpcoesSimulacao = {}) {
  const sessao = { ...sessaoFixture(opcoes.papel, opcoes.adminPlataforma), mfa_pendente: Boolean(opcoes.mfaPendente) };
  const usados = new Set<string>();
  let validos = CODIGOS_RECUPERACAO_FIXTURE.map(normalizarCodigoSimulado);
  const codigos = {
    restantes: opcoes.codigosRestantes === undefined ? 10 : opcoes.codigosRestantes,
    geradosEm: opcoes.codigosRestantes === null ? null : ("2026-11-20T13:00:00Z" as string | null),
  };
  const tratarSaas = criarSimulacaoSaas(
    {
      papel: sessao.papel,
      permissoes: sessao.permissoes,
      adminPlataforma: Boolean(opcoes.adminPlataforma),
      ia: opcoes.ia,
      exportacaoGrande: opcoes.exportacaoGrande,
    },
    json,
    problema,
  );
  const requisicoes: RequisicaoRegistrada[] = [];
  const lotes: LoteSimulado[] = [];
  const assinaturas: Record<string, unknown>[] = [];

  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const registro: RequisicaoRegistrada = {
      metodo: req.method(),
      url,
      corpo: req.postData(),
      cabecalhos: req.headers(),
    };
    requisicoes.push(registro);
    const chave = `${registro.metodo} ${url.pathname}`;
    const extra = opcoes.rotas?.[chave];
    if (extra) return extra(route, registro);

    const escrita = ["POST", "PUT", "PATCH", "DELETE"].includes(registro.metodo);
    // rotas públicas (sem sessão) não usam o token CSRF da sessão
    const publica = ["/api/v1/alertas/descadastrar", "/api/v1/onboarding/solicitacoes"].includes(url.pathname);
    if (escrita && !publica && registro.cabecalhos["x-csrf-token"] !== CSRF_FIXTURE) {
      return problema(route, 403, "Token CSRF inválido.", "csrf_invalido");
    }

    const p = url.pathname;
    if (p === "/api/v1/sessao") return json(route, sessao);

    // MFA: códigos de recuperação
    if (p === "/api/v1/auth/mfa/recuperar" && registro.metodo === "POST") {
      const { codigo } = JSON.parse(registro.corpo ?? "{}") as { codigo?: string };
      const normalizado = normalizarCodigoSimulado(codigo ?? "");
      if (!validos.includes(normalizado) || usados.has(normalizado)) {
        return problema(route, 400, "Código inválido ou já utilizado.", "codigo_invalido");
      }
      usados.add(normalizado);
      codigos.restantes = Math.max(0, (codigos.restantes ?? 0) - 1);
      sessao.mfa_pendente = false;
      return json(route, sessao);
    }
    if (p === "/api/v1/auth/mfa/codigos-recuperacao" && registro.metodo === "GET") {
      return json(route, { restantes: codigos.restantes ?? 0, gerados_em: codigos.geradosEm });
    }
    if (p === "/api/v1/auth/mfa/codigos-recuperacao" && registro.metodo === "POST") {
      const { senha_atual: senha } = JSON.parse(registro.corpo ?? "{}") as { senha_atual?: string };
      if (senha !== SENHA_FIXTURE) return problema(route, 400, "Senha atual incorreta.", "senha_atual_incorreta");
      validos = NOVOS_CODIGOS_FIXTURE.map(normalizarCodigoSimulado);
      usados.clear();
      Object.assign(codigos, { restantes: 10, geradosEm: "2026-11-24T15:00:00Z" });
      return json(route, { codigos: NOVOS_CODIGOS_FIXTURE, gerados_em: codigos.geradosEm });
    }
    if (p === "/api/v1/saude/pronto") return json(route, { status: "pronto" });
    if (p === "/api/v1/visao-geral") return json(route, VISAO_GERAL);
    if (p === "/api/v1/integracoes") return json(route, INTEGRACOES);
    if (p === "/api/v1/buscas-salvas") return json(route, []);

    // compras
    if (p === "/api/v1/precos/pesquisa") {
      const termo = url.searchParams.get("termo") ?? "";
      if (termo.length < 3) return problema(route, 422, "Verifique os campos destacados.");
      if (termo.includes("inexistente")) return json(route, { ...PESQUISA_FIXTURE, grupos: [], dados_ate: null });
      return json(route, { ...PESQUISA_FIXTURE, parametros: Object.fromEntries(url.searchParams) });
    }
    if (p === "/api/v1/precos/pesquisa.csv") {
      return route.fulfill({
        status: 200,
        contentType: "text/csv; charset=utf-8",
        headers: { "Content-Disposition": 'attachment; filename="pesquisa-precos.csv"' },
        body: "Seção;Campo/Controle\nMetodologia;FIXTURE\n",
      });
    }
    if (p === "/api/v1/contratacoes") return json(route, CONTRATACOES_FIXTURE);

    // fornecedores
    const sancoes = /^\/api\/v1\/fornecedores\/([^/]+)\/sancoes(\.csv|\/consultar)?$/.exec(p);
    if (sancoes) {
      const resultado = validarCnpj(decodeURIComponent(sancoes[1] ?? ""));
      if (!resultado.ok) return problema(route, 422, "CNPJ inválido (formato ou dígito verificador).", "cnpj_invalido");
      if (sancoes[2] === "/consultar") {
        return problema(route, 409, "Consulta indisponível: integração com a CGU não verificada (sem chave de API).", "fonte_inativa");
      }
      if (sancoes[2] === ".csv") {
        return route.fulfill({
          status: 200,
          contentType: "text/csv; charset=utf-8",
          headers: { "Content-Disposition": 'attachment; filename="comprovante-sancoes.csv"' },
          body: `Seção;Item\nCNPJ;${resultado.cnpj}\n`,
        });
      }
      return json(route, comprovanteFixture(resultado.cnpj));
    }

    // fiscal
    if (p === "/api/v1/fiscal/rreo") {
      const exercicio = url.searchParams.get("exercicio");
      if (url.searchParams.get("municipio_ibge") !== "5213400" || exercicio !== "2024") {
        return json(route, { ...RREO_FIXTURE, coletado_em: null, observacoes: [], entregas: [] });
      }
      return json(route, RREO_FIXTURE);
    }
    if (p === "/api/v1/fiscal/serie") {
      const conta = url.searchParams.get("conta");
      const coluna = url.searchParams.get("coluna");
      return json(
        route,
        RREO_FIXTURE.observacoes.filter((o) => o.conta_codigo === conta && o.coluna === coluna),
      );
    }

    // importações
    if (p === "/api/v1/importacoes" && registro.metodo === "GET") return json(route, lotes.map((l) => l.lote));
    if (p === "/api/v1/importacoes" && registro.metodo === "POST") {
      const modelo = url.searchParams.get("modelo") ?? "";
      if (!CAMPOS_MODELO[modelo]) return problema(route, 422, "Modelo ou fonte não permitidos para importação.", "origem_invalida");
      const texto = req.postDataBuffer()?.toString("utf8") ?? "";
      const [cabecalho = "", ...resto] = texto.split(/\r?\n/).filter((l) => l.trim());
      const colunas = cabecalho.split(";").map((c) => c.trim());
      const linhas = resto.map((l) => Object.fromEntries(l.split(";").map((v, i) => [colunas[i] ?? `c${i}`, v.trim()])));
      const id = `00000000-0000-7000-8000-${String(lotes.length + 1).padStart(12, "0")}`;
      const lote = {
        id,
        fonte: url.searchParams.get("fonte") ?? "",
        modelo,
        arquivo: url.searchParams.get("nome") ?? "arquivo.csv",
        sha256: "f".repeat(64),
        codificacao: "utf-8",
        colunas,
        mapeamento: null,
        status: "recebido",
        linhas: linhas.length,
        erros: 0,
        duplicadas: 0,
        criado_em: "2026-11-24T10:00:00Z",
        revisado_em: null,
        nota_revisao: null,
      };
      lotes.unshift({ lote, linhas, problemas: [] });
      return json(route, lote, 201);
    }
    const lote = /^\/api\/v1\/importacoes\/([^/]+)(\/mapeamento|\/revisao)?$/.exec(p);
    if (lote) {
      const alvo = lotes.find((l) => l.lote.id === lote[1]);
      if (!alvo) return problema(route, 404, "Lote de importação não encontrado.");
      const campos = CAMPOS_MODELO[String(alvo.lote.modelo)] ?? {};
      const relatorio = () => ({ ...alvo.lote, campos_do_modelo: campos, amostra_problemas: alvo.problemas });
      if (lote[2] === "/mapeamento") {
        const { mapeamento } = JSON.parse(registro.corpo ?? "{}") as { mapeamento: Record<string, string> };
        const faltando = Object.entries(campos).find(([c, d]) => d.obrigatorio && !mapeamento[c]);
        if (faltando) return problema(route, 422, `Campo obrigatório sem coluna mapeada: ${faltando[0]}.`, "mapeamento_invalido");
        const vistos = new Set<string>();
        alvo.problemas = [];
        let erros = 0;
        let duplicadas = 0;
        alvo.linhas.forEach((linha, indice) => {
          const errosLinha: { campo: string; mensagem: string }[] = [];
          const cnpj = linha[mapeamento.cnpj_beneficiario ?? ""] ?? "";
          if (!validarCnpj(cnpj).ok) errosLinha.push({ campo: "cnpj_beneficiario", mensagem: "CNPJ inválido (dígito verificador)" });
          if (!/^\d{1,3}(\.\d{3})*,\d{2}$/.test(linha[mapeamento.valor ?? ""] ?? "")) {
            errosLinha.push({ campo: "valor", mensagem: "valor monetário em formato ambíguo ou desconhecido" });
          }
          const chaveNatural = `${cnpj}|${linha[mapeamento.competencia ?? ""] ?? ""}`;
          const duplicada = errosLinha.length === 0 && vistos.has(chaveNatural);
          vistos.add(chaveNatural);
          if (errosLinha.length) erros += 1;
          if (duplicada) duplicadas += 1;
          if (errosLinha.length || duplicada) {
            alvo.problemas.push({ linha: indice + 2, dados: linha, erros: errosLinha, duplicada });
          }
        });
        Object.assign(alvo.lote, { mapeamento, erros, duplicadas, status: erros ? "com_erros" : "validado" });
        return json(route, relatorio());
      }
      if (lote[2] === "/revisao") {
        const corpo = JSON.parse(registro.corpo ?? "{}") as { decisao: string; nota: string | null };
        if (alvo.lote.status !== "validado" && alvo.lote.status !== "com_erros") {
          return problema(route, 409, "Mapeie e valide o lote antes da revisão.");
        }
        if (corpo.decisao === "aprovar" && alvo.lote.erros) {
          return problema(route, 409, "Lote com erros não pode ser aprovado; corrija o arquivo.", "lote_com_erros");
        }
        Object.assign(alvo.lote, {
          status: corpo.decisao === "aprovar" ? "aprovado" : "rejeitado",
          revisado_em: "2026-11-24T11:00:00Z",
          nota_revisao: corpo.nota,
        });
        return json(route, alvo.lote);
      }
      return json(route, relatorio());
    }

    // alertas
    if (p === "/api/v1/alertas/tipos") return json(route, TIPOS_ALERTA);
    if (p === "/api/v1/alertas/eventos") {
      const tipo = url.searchParams.get("tipo");
      return json(route, EVENTOS_FIXTURE.filter((e) => !tipo || e.tipo === tipo));
    }
    if (p === "/api/v1/alertas/assinaturas" && registro.metodo === "GET") return json(route, assinaturas);
    if (p === "/api/v1/alertas/assinaturas" && registro.metodo === "POST") {
      const corpo = JSON.parse(registro.corpo ?? "{}") as Record<string, unknown>;
      if (corpo.canal === "whatsapp") {
        return problema(
          route,
          422,
          "Canal WhatsApp não habilitado nesta instalação (requer instância WAHA autorizada).",
          "canal_indisponivel",
        );
      }
      const nova = {
        id: `00000000-0000-7000-8000-0000000a${String(assinaturas.length + 1).padStart(4, "0")}`,
        nome: corpo.nome,
        tipos: corpo.tipos,
        municipio_ibge: corpo.municipio_ibge ?? null,
        sujeito: corpo.sujeito ?? null,
        canal: corpo.canal ?? "email",
        telefone_final: null,
        frequencia: corpo.frequencia,
        hora_envio: corpo.hora_envio ?? 8,
        dia_semana: corpo.dia_semana ?? 1,
        fuso: corpo.fuso ?? "America/Sao_Paulo",
        ativa: true,
        descadastrada_em: null,
        criada_em: "2026-11-24T12:00:00Z",
      };
      assinaturas.unshift(nova);
      return json(route, nova, 201);
    }
    const assinatura = /^\/api\/v1\/alertas\/assinaturas\/([^/]+)$/.exec(p);
    if (assinatura) {
      const indice = assinaturas.findIndex((a) => a.id === assinatura[1]);
      if (indice < 0) return problema(route, 404, "Assinatura não encontrada.");
      if (registro.metodo === "DELETE") {
        assinaturas.splice(indice, 1);
        return route.fulfill({ status: 204, body: "" });
      }
      Object.assign(assinaturas[indice] ?? {}, JSON.parse(registro.corpo ?? "{}"));
      return json(route, assinaturas[indice]);
    }
    if (p === "/api/v1/alertas/entregas") {
      return json(route, [
        {
          id: "00000000-0000-7000-8000-0000000d0001",
          assinatura_id: "00000000-0000-7000-8000-0000000affff",
          tipo: "imediata",
          canal: "email",
          status: "falha_temporaria",
          tentativas: 2,
          eventos: 1,
          ultimo_erro: "SMTP indisponível (FIXTURE)",
          motivo_cancelamento: null,
          proxima_tentativa_em: "2026-11-24T13:00:00Z",
          enviada_em: null,
          criada_em: "2026-11-24T12:30:00Z",
        },
        {
          id: "00000000-0000-7000-8000-0000000d0002",
          assinatura_id: "00000000-0000-7000-8000-0000000affff",
          tipo: "resumo",
          canal: "email",
          status: "cancelado",
          tentativas: 0,
          eventos: 3,
          ultimo_erro: null,
          motivo_cancelamento: "descadastrado",
          proxima_tentativa_em: null,
          enviada_em: null,
          criada_em: "2026-11-23T11:00:00Z",
        },
      ]);
    }
    if (p === "/api/v1/alertas/descadastrar") {
      const { token } = JSON.parse(registro.corpo ?? "{}") as { token?: string };
      if (token === TOKEN_DESCADASTRO_LIMITE) {
        return problema(route, 429, "Muitas tentativas. Aguarde alguns minutos e tente novamente.", "limite_excedido", {
          "Retry-After": "600",
        });
      }
      if (token !== TOKEN_DESCADASTRO_OK) return problema(route, 404, "Link de descadastro inválido.", "token_invalido");
      return json(route, {
        descadastrado: true,
        mensagem:
          "Pronto: você não receberá mais alertas desta assinatura. As demais assinaturas não foram alteradas.",
      });
    }

    // relatórios
    if (p === "/api/v1/relatorios/alertas") {
      return json(route, {
        inicio: url.searchParams.get("inicio"),
        fim: url.searchParams.get("fim"),
        fuso: "America/Sao_Paulo",
        gerado_em: "2026-11-24T12:45:00Z",
        sha256: "9f".repeat(32),
        eventos_por_tipo: TIPOS_ALERTA.map((t) => ({
          tipo: t.codigo,
          descricao: t.descricao,
          quantidade: t.codigo === "pncp.contratacao" ? 1 : 0,
        })),
        eventos: EVENTOS_FIXTURE,
        eventos_truncados: false,
        entregas: { escopo: "organizacao", enviadas: 0, pendentes: 1, falhas: 0, canceladas: 1 },
        fontes: [
          {
            codigo: "cgu.api",
            nome: "CGU — API do Portal da Transparência (FIXTURE)",
            publicador: "Controladoria-Geral da União",
            status: "nao_verificado",
            contrato_verificado_em: null,
            ultima_sincronizacao_ok: null,
            tipos_de_evento: ["emenda.documento", "sancao.registro", "convenio.registro", "convenio.vigencia"],
          },
          {
            codigo: "pncp.consulta",
            nome: "PNCP — API de consulta (FIXTURE)",
            publicador: "Portal Nacional de Contratações Públicas",
            status: "ativo",
            contrato_verificado_em: "2026-11-24T03:00:00Z",
            ultima_sincronizacao_ok: "2026-11-24T05:00:00Z",
            tipos_de_evento: ["pncp.contratacao"],
          },
        ],
        ressalvas: [
          "Relatório informativo baseado em dados oficiais; não constitui parecer jurídico nem autoriza despesa.",
          "Fonte CGU — API do Portal da Transparência (FIXTURE) não está ativa (nao_verificado): eventos de emenda.documento, sancao.registro, convenio.registro, convenio.vigencia não são gerados no período.",
        ],
      });
    }
    if (p === "/api/v1/relatorios/alertas.csv") {
      return route.fulfill({
        status: 200,
        contentType: "text/csv; charset=utf-8",
        headers: { "Content-Disposition": 'attachment; filename="alertas.csv"' },
        body: "Detectado em (Brasília);Tipo\n",
      });
    }

    if (await tratarSaas(route, registro)) return;

    return problema(route, 404, `Rota não simulada: ${p}`);
  });

  return { requisicoes };
}
