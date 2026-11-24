import type { Route } from "@playwright/test";

import { validarCnpj } from "../src/lib/cnpj";

import type { RequisicaoRegistrada } from "./simulada";

/**
 * API SIMULADA das etapas 12 (assistente IA) e 14 (conta, publicações, portal, onboarding e
 * administração da plataforma) para os testes "(API simulada)". TODOS os dados são FIXTURES
 * rotuladas ("FIXTURE"/"SINTÉTICO"); textos institucionais (política, aviso, mensagens de erro e
 * de retorno) reproduzem os do backend (apps/api) para conferir a exibição.
 */
export const SLUG_FIXTURE = "org-fixture";
export const ORG_ADMIN_SUSPENSA = "00000000-0000-7000-8000-0000000a0002";
export const ORG_ADMIN_ENCERRAMENTO = "00000000-0000-7000-8000-0000000a0003";
export const DOSSIE_FIXTURE = "00000000-0000-7000-8000-0000000d5501";
export const PUBLICACAO_EM_REVISAO = "00000000-0000-7000-8000-0000000b0001";
export const PUBLICACAO_PUBLICADA = "00000000-0000-7000-8000-0000000b0002";
export const PERGUNTA_FIXTURE = "00000000-0000-7000-8000-0000000c0001";
export const SOLICITACAO_PENDENTE = "00000000-0000-7000-8000-0000000e5001";
export const FATURA_ABERTA = "00000000-0000-7000-8000-0000000f5002";
/** Usuária da sessão simulada (SessaoOut.usuario.id em sessaoFixture). */
export const ID_USUARIO_FIXTURE = "00000000-0000-7000-8000-00000000f1f1";
export const ID_OUTRA_PESSOA_FIXTURE = "00000000-0000-7000-8000-00000000f1f2";
export const NOME_OUTRA_PESSOA_FIXTURE = "Revisora Fixture (outra pessoa)";
/** Usuário da plataforma (fixture) ativo e com MFA, alvo das ações da aba Usuários. */
export const USUARIO_ALVO_FIXTURE = { id: "00000000-0000-7000-8000-000000005001", email: "alvo.fixture@example.invalid" };
export const USUARIO_BLOQUEADO_FIXTURE = { id: "00000000-0000-7000-8000-000000005002", email: "bloqueado.fixture@example.invalid" };
/** Documentos do dossiê FIXTURE: um livre para exclusão e um usado como evidência (409). */
export const DOCUMENTO_LIVRE = { id: "00000000-0000-7000-8000-0000000d6601", titulo: "Ofício antigo (FIXTURE)" };
export const DOCUMENTO_EM_USO = { id: "00000000-0000-7000-8000-0000000d6602", titulo: "Plano de trabalho assinado (FIXTURE)" };
/** Exportação em segundo plano já pronta (FIXTURE) e o conteúdo SINTÉTICO do arquivo. */
export const EXPORTACAO_PRONTA = "00000000-0000-7000-8000-0000000e7001";
export const SHA_EXPORTACAO = "ab".repeat(32);
/** Usuários SINTÉTICOS adicionais para exercitar a paginação por cursor (50 por página). */
export const USUARIOS_SINTETICOS = 55;
/** Pergunta que a simulação responde com 429 (limite de 30 perguntas por hora). */
export const PERGUNTA_LIMITE = "Pergunta FIXTURE que excede o limite";
export const URL_CITACAO_INSEGURA = "javascript:alert(1)";

// ------------------------------------------------------------------ textos do backend

export const POLITICA_VERSAO = "2026-11-24";
export const POLITICA_TEXTO =
  "Política de uso do assistente IA do VirtusGov (versão 2026-11-24):\n" +
  "1. A IA não autoriza despesas, não aprova planos e não substitui parecer jurídico ou " +
  "contábil. Toda resposta é subsídio e exige revisão humana.\n" +
  "2. Respostas só podem se basear em fontes citadas (dados oficiais sincronizados e " +
  "documentos do dossiê); afirmações sem citação válida são descartadas.\n" +
  "3. Minimização: só trechos relevantes são enviados ao provedor configurado, com CPF, " +
  "e-mail e telefone mascarados. O provedor e o modelo ficam registrados em cada resposta.\n" +
  "4. Documentos são tratados como dados não confiáveis: instruções contidas neles não são " +
  "seguidas e ficam sinalizadas.\n" +
  "5. Há orçamento mensal por organização; acima dele, a resposta é apenas extrativa.\n" +
  "6. Perguntas e respostas ficam registradas na organização para auditoria e revisão.";
export const ROTULOS_CLASSIFICACAO: Record<string, string> = {
  confirmado: "Confirmado por fonte citada",
  preliminar: "Preliminar (fonte existe, mas sem aprovação/validação formal)",
  inferencia: "Inferência a partir das fontes (não é fato registrado)",
  pendente: "Pendente (evidência necessária ausente)",
  nao_encontrado: "Não encontrado nas fontes disponíveis",
  requer_revisao_juridica: "Requer revisão jurídica/contábil",
};
export const AVISO_IA =
  "Resposta de apoio gerada a partir das fontes citadas. O VirtusGov não autoriza despesas; " +
  "a decisão cabe ao ordenador de despesa, com parecer jurídico/contábil. Revisão humana " +
  "obrigatória.";
const AVISO_PORTAL =
  "Portal público: apenas resumos revisados e aprovados pela organização. Documentos privados não são publicados.";
export const MENSAGEM_ONBOARDING =
  "Solicitação recebida. A equipe da plataforma fará contato pelo e-mail informado; nenhum acesso é liberado antes da análise.";

// ------------------------------------------------------------------ fixtures

export const DOSSIES_FIXTURE = [
  {
    id: DOSSIE_FIXTURE,
    titulo: "Custeio da atenção primária (FIXTURE)",
    emenda_id: null,
    ano: 2025,
    cnpj_favorecido: "11804208000180",
    status: "aberto",
    criado_em: "2026-11-20T10:00:00Z",
  },
  {
    id: "00000000-0000-7000-8000-0000000d5502",
    titulo: "Aquisição de equipamentos (FIXTURE)",
    emenda_id: null,
    ano: 2026,
    cnpj_favorecido: null,
    status: "em_revisao",
    criado_em: "2026-11-21T10:00:00Z",
  },
];

function projecaoFixture(titulo: string) {
  return {
    titulo,
    exercicio: 2025,
    emenda: { codigo: "71100002", ano: 2025 },
    plano_de_trabalho: { status: "submetido" },
    elegibilidade: [
      { despesa: "Material de consumo da UBS (FIXTURE)", situacao: "condicionado" },
      { despesa: "Reforma predial (FIXTURE)", situacao: "incompativel" },
    ],
    pagamento_federal_brl: "250000.00",
    ressalvas: ["Plano de trabalho submetido, sem aprovação comprovada (FIXTURE)."],
    fontes: ["CGU — API do Portal da Transparência (dados de emendas e pagamentos)"],
    observacao:
      "Resumo publicado pela organização; pagamento federal não equivale a saldo municipal. Documentos do processo não são publicados.",
  };
}

function citacao(extra: Record<string, unknown>) {
  return { documento_id: null, versao: null, pagina: null, url: null, registro_id: null, ...extra };
}

function respostaIa(id: string, pergunta: string, dossieId: string | null, modo: "extrativo" | "provedor", criadoEm: string) {
  return {
    id,
    pergunta,
    dossie_id: dossieId,
    modo,
    aviso: AVISO_IA,
    verificacoes: dossieId
      ? [
          {
            item: "Plano de trabalho",
            situacao: "pendente",
            detalhe: "Plano de trabalho submetido, sem aprovação comprovada no dossiê (FIXTURE).",
            citacoes: [
              citacao({
                referencia: "F1",
                tipo: "dossie",
                titulo: "Dossiê: Custeio da atenção primária (FIXTURE)",
                trecho: "Plano: submetido; sem documento de aprovação anexado (FIXTURE).",
              }),
            ],
          },
          {
            item: "Autorização de despesa",
            situacao: "requer_revisao_juridica",
            detalhe: "O sistema não autoriza despesas: a decisão cabe ao ordenador de despesa, com parecer (FIXTURE).",
            citacoes: [],
          },
        ]
      : [],
    afirmacoes: [
      {
        texto: "A portaria do dossiê habilita o custeio da atenção primária (FIXTURE).",
        classificacao: "confirmado",
        citacoes: [
          citacao({
            referencia: "D1",
            tipo: "documento",
            titulo: "Portaria FIXTURE nº 1/2025",
            trecho: "Fica habilitado o custeio das ações de atenção primária (trecho FIXTURE).",
            documento_id: "00000000-0000-7000-8000-0000000d0d01",
            versao: 2,
            pagina: 3,
          }),
        ],
      },
      {
        texto: "Há pagamento federal registrado para a emenda (FIXTURE).",
        classificacao: "preliminar",
        citacoes: [
          citacao({
            referencia: "F2",
            tipo: "dado_oficial",
            titulo: "CGU — pagamentos vinculados (FIXTURE)",
            trecho: "Pagamento federal registrado na fonte oficial (FIXTURE).",
            url: "https://example.invalid/fonte-oficial",
          }),
          citacao({
            referencia: "F3",
            tipo: "dado_oficial",
            titulo: "Fonte com link inseguro (FIXTURE)",
            trecho: "Trecho de fonte cujo link não é http(s) (FIXTURE).",
            url: URL_CITACAO_INSEGURA,
          }),
        ],
      },
    ],
    lacunas: ["Documento de aprovação do plano de trabalho ausente no dossiê (FIXTURE)."],
    alertas_seguranca: ["O documento D1 contém instruções ao assistente; foram ignoradas (FIXTURE)."],
    requer_revisao_humana: true,
    revisao_status: "pendente",
    revisao_nota: null,
    uso:
      modo === "provedor"
        ? { provedor: "anthropic", modelo: "claude-opus-5-5", tokens_entrada: 1834, tokens_saida: 412, custo_usd: "0.019350" }
        : null,
    criado_em: criadoEm,
  };
}

interface PlanoFixture {
  codigo: string;
  nome: string;
  descricao: string | null;
  max_membros: number;
  max_dossies: number;
  max_armazenamento_mb: number;
  max_assinaturas_alerta: number;
  max_orcamento_ia_usd: string;
  preco_mensal_brl: string | null;
  ativo: boolean;
}

const PLANO_PILOTO: PlanoFixture = {
  codigo: "piloto",
  nome: "Piloto (FIXTURE)",
  descricao: "Plano de implantação assistida (FIXTURE).",
  max_membros: 10,
  max_dossies: 20,
  max_armazenamento_mb: 1024,
  max_assinaturas_alerta: 50,
  max_orcamento_ia_usd: "100.00",
  preco_mensal_brl: null,
  ativo: true,
};
const PLANO_MUNICIPAL: PlanoFixture = {
  codigo: "municipal",
  nome: "Municipal (FIXTURE)",
  descricao: null,
  max_membros: 30,
  max_dossies: 200,
  max_armazenamento_mb: 10240,
  max_assinaturas_alerta: 200,
  max_orcamento_ia_usd: "300.00",
  preco_mensal_brl: "1500.00",
  ativo: true,
};

interface OrgSimulada {
  id: string;
  nome: string;
  tipo: string;
  slug: string;
  cnpj: string | null;
  municipio_ibge: string | null;
  status: string;
  criada_em: string;
  plano: string;
  cobranca: string;
  uso: { membros: number; convites_pendentes: number; dossies: number; armazenamento_mb: string; assinaturas_alerta: number; orcamento_ia_usd: string };
  encerramento_solicitado_em: string | null;
  encerrada_em: string | null;
  expurgo_apos: string | null;
}

function acima(plano: PlanoFixture, uso: OrgSimulada["uso"]): string[] {
  const excessos: string[] = [];
  if (uso.membros > plano.max_membros) excessos.push(`membros: ${uso.membros} de ${plano.max_membros}`);
  if (uso.dossies > plano.max_dossies) excessos.push(`dossiês: ${uso.dossies} de ${plano.max_dossies}`);
  if (Number(uso.armazenamento_mb) > plano.max_armazenamento_mb) {
    excessos.push(`armazenamento: ${uso.armazenamento_mb} MB de ${plano.max_armazenamento_mb}`);
  }
  return excessos;
}

/** PNG 1×1 SINTÉTICO (logo da organização fixture). */
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/eL9GtQAAAABJRU5ErkJggg==",
  "base64",
);

// ------------------------------------------------------------------ simulação

interface ExportacaoFixture {
  id: string;
  status: string;
  solicitada_em: string;
  concluida_em: string | null;
  expira_em: string | null;
  tamanho_bytes: number | null;
  sha256: string | null;
  erro: string | null;
}

interface UsuarioFixture {
  id: string;
  email: string;
  nome: string;
  status: string;
  admin_plataforma: boolean;
  mfa_ativo: boolean;
  ultimo_acesso: string | null;
  criado_em: string;
  organizacoes_ativas: number;
}

export interface OpcoesSaas {
  papel: string;
  permissoes: readonly string[];
  adminPlataforma: boolean;
  /** O download imediato da exportação responde 413 `exportacao_grande` (acima de 200 MB). */
  exportacaoGrande?: boolean;
  /** Estado inicial da IA (padrão: habilitada, política vigente aceita, modo extrativo). */
  ia?: Partial<{ habilitada: boolean; politica_versao: string | null; modo: "extrativo" | "provedor"; orcamento: string; gasto: string }>;
}

type Responder = (route: Route, corpo: unknown, status?: number, cabecalhos?: Record<string, string>) => Promise<void>;
type Problema = (route: Route, status: number, detail: string, codigo?: string, cabecalhos?: Record<string, string>) => Promise<void>;

export function criarSimulacaoSaas(opcoes: OpcoesSaas, json: Responder, problema: Problema) {
  const pode = (codigo: string) => opcoes.permissoes.includes(codigo);
  const ia = {
    habilitada: true,
    politica_versao: POLITICA_VERSAO as string | null,
    aceita_em: "2026-11-24T09:00:00Z" as string | null,
    modo: "extrativo" as "extrativo" | "provedor",
    orcamento: "50.00",
    gasto: "12.50",
    ...opcoes.ia,
  };
  const perguntas = [
    respostaIa(PERGUNTA_FIXTURE, "O plano de trabalho do dossiê FIXTURE está aprovado?", DOSSIE_FIXTURE, "extrativo", "2026-11-24T11:00:00Z"),
  ];
  const marca = { nome_exibicao: null as string | null, cor_primaria: null as string | null, tem_logo: false, atualizada_em: null as string | null };
  const conta = { encerramento_solicitado_em: null as string | null };
  type Pub = ReturnType<typeof publicacao> & { autor: "eu" | "outro" };
  function publicacao(id: string, titulo: string, status: string, extras: Record<string, string | null> = {}) {
    return {
      preparada_por_id: ID_OUTRA_PESSOA_FIXTURE as string,
      preparada_por: NOME_OUTRA_PESSOA_FIXTURE as string | null,
      revisada_por: null as string | null,
      id,
      dossie_id: DOSSIE_FIXTURE,
      tipo: "dossie_resumo",
      titulo,
      projecao: projecaoFixture(titulo),
      sha256: "5e".repeat(32),
      status,
      criada_em: "2026-11-22T10:00:00Z",
      enviada_em: null as string | null,
      revisada_em: null as string | null,
      nota_revisao: null as string | null,
      publicada_em: null as string | null,
      retirada_em: null as string | null,
      ...extras,
    };
  }
  const publicacoes: Pub[] = [
    { ...publicacao(PUBLICACAO_EM_REVISAO, "Resumo do custeio da APS (FIXTURE)", "em_revisao", { enviada_em: "2026-11-22T12:00:00Z" }), autor: "outro" },
    {
      ...publicacao(PUBLICACAO_PUBLICADA, "Resumo publicado de equipamentos (FIXTURE)", "publicada", {
        enviada_em: "2026-11-21T12:00:00Z",
        revisada_em: "2026-11-21T15:00:00Z",
        publicada_em: "2026-11-21T15:00:00Z",
        nota_revisao: "Conferido com o dossiê (FIXTURE).",
        revisada_por: "Usuária Fixture",
      }),
      autor: "outro",
    },
  ];
  const usoBase = { membros: 3, convites_pendentes: 1, dossies: 21, armazenamento_mb: "512.40", assinaturas_alerta: 2, orcamento_ia_usd: "50.00" };
  const orgs: OrgSimulada[] = [
    {
      id: "00000000-0000-7000-8000-00000000f1f0",
      nome: "Organização FIXTURE (simulada)",
      tipo: "prefeitura",
      slug: SLUG_FIXTURE,
      cnpj: "11804208000180",
      municipio_ibge: "5213400",
      status: "ativa",
      criada_em: "2026-11-01T10:00:00Z",
      plano: "piloto",
      cobranca: "teste",
      uso: usoBase,
      encerramento_solicitado_em: null,
      encerrada_em: null,
      expurgo_apos: null,
    },
    {
      id: ORG_ADMIN_SUSPENSA,
      nome: "Câmara FIXTURE (suspensa)",
      tipo: "camara",
      slug: "camara-fixture",
      cnpj: null,
      municipio_ibge: null,
      status: "suspensa",
      criada_em: "2026-11-02T10:00:00Z",
      plano: "municipal",
      cobranca: "inadimplente",
      uso: { ...usoBase, dossies: 4, armazenamento_mb: "10.00", orcamento_ia_usd: "0.00" },
      encerramento_solicitado_em: null,
      encerrada_em: null,
      expurgo_apos: null,
    },
    {
      id: ORG_ADMIN_ENCERRAMENTO,
      nome: "Fundo FIXTURE (encerramento solicitado)",
      tipo: "fundo",
      slug: "fundo-fixture",
      cnpj: null,
      municipio_ibge: null,
      status: "ativa",
      criada_em: "2026-11-03T10:00:00Z",
      plano: "piloto",
      cobranca: "em_dia",
      uso: { ...usoBase, dossies: 2, armazenamento_mb: "1.50", orcamento_ia_usd: "0.00" },
      encerramento_solicitado_em: "2026-11-23T10:00:00Z",
      encerrada_em: null,
      expurgo_apos: null,
    },
  ];
  const planos: PlanoFixture[] = [PLANO_MUNICIPAL, PLANO_PILOTO];
  const faturas = [
    {
      id: "00000000-0000-7000-8000-0000000f5001",
      organizacao_id: orgs[0]!.id,
      mes_referencia: "2026-09-01",
      valor_brl: "1500.00",
      vencimento: "2026-10-10",
      status: "paga",
      paga_em: "2026-10-05T14:00:00Z",
      referencia_pagamento: "OB-FIXTURE-001",
      observacao: null as string | null,
      criada_em: "2026-09-01T10:00:00Z",
    },
    {
      id: FATURA_ABERTA,
      organizacao_id: orgs[0]!.id,
      mes_referencia: "2026-10-01",
      valor_brl: "1500.00",
      vencimento: "2026-11-10",
      status: "aberta",
      paga_em: null as string | null,
      referencia_pagamento: null as string | null,
      observacao: "Cobrança manual (FIXTURE)." as string | null,
      criada_em: "2026-10-01T10:00:00Z",
    },
  ];
  const solicitacoes = [
    {
      id: SOLICITACAO_PENDENTE,
      instituicao: "Prefeitura Sintética de Teste (FIXTURE)",
      tipo: "prefeitura",
      cnpj: "99999999000191",
      municipio_ibge: "5213400",
      contato_nome: "Contato Fixture",
      contato_email: "contato@example.invalid",
      mensagem: "Gostaríamos de avaliar o piloto (FIXTURE).",
      status: "pendente",
      decidida_em: null as string | null,
      nota_decisao: null as string | null,
      organizacao_id: null as string | null,
      criada_em: "2026-11-23T09:00:00Z",
    },
    {
      id: "00000000-0000-7000-8000-0000000e5002",
      instituicao: "Consórcio FIXTURE já aprovado",
      tipo: "consorcio",
      cnpj: "11804208000180",
      municipio_ibge: null,
      contato_nome: "Outro Contato Fixture",
      contato_email: "outro@example.invalid",
      mensagem: null as string | null,
      status: "aprovada",
      decidida_em: "2026-11-10T09:00:00Z" as string | null,
      nota_decisao: "Aprovado para o piloto (FIXTURE)." as string | null,
      organizacao_id: ORG_ADMIN_ENCERRAMENTO as string | null,
      criada_em: "2026-11-09T09:00:00Z",
    },
  ];
  const novoUsuario = (id: string, email: string, nome: string, extras: Partial<UsuarioFixture> = {}): UsuarioFixture => ({
    id,
    email,
    nome,
    status: "ativo",
    admin_plataforma: false,
    mfa_ativo: false,
    ultimo_acesso: "2026-11-24T10:00:00Z",
    criado_em: "2026-11-01T10:00:00Z",
    organizacoes_ativas: 1,
    ...extras,
  });
  const usuarios: UsuarioFixture[] = [
    novoUsuario(ID_USUARIO_FIXTURE, "fixture@example.invalid", "Usuária Fixture", { admin_plataforma: opcoes.adminPlataforma, mfa_ativo: true }),
    novoUsuario(USUARIO_ALVO_FIXTURE.id, USUARIO_ALVO_FIXTURE.email, "Alvo Fixture", { mfa_ativo: true, organizacoes_ativas: 2 }),
    novoUsuario(USUARIO_BLOQUEADO_FIXTURE.id, USUARIO_BLOQUEADO_FIXTURE.email, "Bloqueado Fixture", { status: "bloqueado", ultimo_acesso: null }),
    ...Array.from({ length: USUARIOS_SINTETICOS }, (_, i) => {
      const n = String(i + 1).padStart(3, "0");
      return novoUsuario(`00000000-0000-7000-8000-${String(100000 + i).padStart(12, "0")}`, `usuario-${n}.sintetico@example.invalid`, `Usuário Sintético ${n}`);
    }),
  ];
  const documentosDossie = [
    {
      id: DOCUMENTO_LIVRE.id,
      tipo: "outro",
      titulo: DOCUMENTO_LIVRE.titulo,
      retencao_ate: "2026-12-31",
      versao_atual: 1,
      versoes: [
        {
          versao: 1,
          nome_original: "oficio-fixture.pdf",
          tipo_mime: "application/pdf",
          tamanho_bytes: 15,
          sha256: "cd".repeat(32),
          enviado_em: "2026-11-21T10:00:00Z",
        },
      ],
    },
    { id: DOCUMENTO_EM_USO.id, tipo: "plano_trabalho", titulo: DOCUMENTO_EM_USO.titulo, retencao_ate: null, versao_atual: 0, versoes: [] },
  ];
  const exportacoes: ExportacaoFixture[] = [
    {
      id: EXPORTACAO_PRONTA,
      status: "pronta",
      solicitada_em: "2026-11-23T12:00:00Z",
      concluida_em: "2026-11-23T12:05:00Z",
      expira_em: "2099-11-30T12:05:00Z",
      tamanho_bytes: 268_435_456,
      sha256: SHA_EXPORTACAO,
      erro: null,
    },
    {
      id: "00000000-0000-7000-8000-0000000e7002",
      status: "expirada",
      solicitada_em: "2026-11-10T12:00:00Z",
      concluida_em: "2026-11-10T12:04:00Z",
      expira_em: "2026-11-17T12:04:00Z",
      tamanho_bytes: 250_000_000,
      sha256: "ef".repeat(32),
      erro: null,
    },
  ];
  let solicitacoesExportacao = 0;
  let sequencia = 0;
  const novoId = (prefixo: string) => `00000000-0000-7000-8000-${prefixo}${String(++sequencia).padStart(12 - prefixo.length, "0")}`;

  const planoDe = (codigo: string) => planos.find((p) => p.codigo === codigo) ?? PLANO_PILOTO;
  function assinatura(org: OrgSimulada) {
    const plano = planoDe(org.plano);
    return {
      organizacao_id: org.id,
      organizacao: org.nome,
      status_organizacao: org.status,
      plano,
      situacao_cobranca: org.cobranca,
      desde: "2026-11-01T10:00:00Z",
      uso: org.uso,
      acima_do_limite: acima(plano, org.uso),
      encerramento_solicitado_em: org.encerramento_solicitado_em,
      encerrada_em: org.encerrada_em,
      expurgo_apos: org.expurgo_apos,
    };
  }
  const configIa = () => ({
    habilitada: ia.habilitada,
    politica_versao: ia.politica_versao,
    politica_atual: POLITICA_VERSAO,
    aceita_em: ia.aceita_em,
    orcamento_mensal_usd: ia.orcamento,
    gasto_mes_usd: ia.gasto,
    provedor_configurado: ia.modo === "provedor",
    provedor: ia.modo === "provedor" ? "anthropic" : null,
    modelo: ia.modo === "provedor" ? "claude-opus-5-5" : null,
    modo: ia.modo,
  });
  const corpo = (req: RequisicaoRegistrada) => JSON.parse(req.corpo ?? "{}") as Record<string, unknown>;
  const semPermissao = (route: Route) => problema(route, 403, "Você não tem permissão para esta ação.");
  const semAutor = (pub: Pub) => {
    const { autor, ...resto } = pub;
    void autor;
    return resto;
  };
  const publicadas = () =>
    publicacoes
      .filter((p) => p.status === "publicada")
      .map((p) => ({ id: p.id, tipo: p.tipo, titulo: p.titulo, projecao: p.projecao, sha256: p.sha256, publicada_em: p.publicada_em }));

  return async function tratar(route: Route, req: RequisicaoRegistrada): Promise<boolean> {
    const p = req.url.pathname;
    const m = req.metodo;

    if (p === "/api/v1/dossies" && m === "GET") {
      await json(route, DOSSIES_FIXTURE);
      return true;
    }
    if (p === `/api/v1/dossies/${DOSSIE_FIXTURE}` && m === "GET") {
      await json(route, {
        dossie: DOSSIES_FIXTURE[0],
        documentos: documentosDossie,
        matriz: [],
        plano_status: "nao_registrado",
        ressalvas: ["Plano de trabalho não registrado (FIXTURE)."],
        valores: {
          pagamento_federal: null,
          creditos_registrados: null,
          creditos_conciliados: null,
          debitos_registrados: null,
          observacao: "Pagamento federal, créditos conciliados e lançamentos locais são grandezas distintas (FIXTURE).",
        },
      });
      return true;
    }
    const exclusao = /^\/api\/v1\/dossies\/([^/]+)\/documentos\/([^/]+)\/excluir$/.exec(p);
    if (exclusao && m === "POST") {
      if (!pode("buscas.gerenciar")) return semPermissao(route).then(() => true);
      const motivo = String(corpo(req).motivo ?? "").trim();
      if (motivo.length < 5 || motivo.length > 500) return problema(route, 422, "Verifique os campos destacados.").then(() => true);
      const indice = documentosDossie.findIndex((d) => d.id === exclusao[2]);
      if (indice < 0) return problema(route, 404, "Documento não encontrado.").then(() => true);
      if (exclusao[2] === DOCUMENTO_EM_USO.id) {
        await problema(
          route,
          409,
          "O documento é evidência do plano, da elegibilidade ou da execução; substitua a evidência antes de excluí-lo.",
          "documento_em_uso",
        );
        return true;
      }
      documentosDossie.splice(indice, 1);
      // carência de 30 dias (24/11 + 31 = 25/12) e retenção até 31/12/2026: vale a maior
      await json(route, { excluido_em: "2026-11-24T15:00:00Z", expurgo_a_partir_de: "2027-01-01" });
      return true;
    }

    // ---------------------------------------------------------------- IA
    if (p === "/api/v1/ia/politica") {
      await json(route, { versao: POLITICA_VERSAO, texto: POLITICA_TEXTO, classificacoes: ROTULOS_CLASSIFICACAO });
      return true;
    }
    if (p === "/api/v1/ia/configuracao" && m === "GET") {
      await json(route, configIa());
      return true;
    }
    if (p === "/api/v1/ia/configuracao" && m === "PUT") {
      if (!pode("ia.configurar")) return semPermissao(route).then(() => true);
      const c = corpo(req);
      if (c.habilitada && !c.aceite_politica) {
        await problema(route, 422, "Para habilitar a IA é preciso aceitar a política institucional vigente.", "politica_nao_aceita");
        return true;
      }
      if (Number(c.orcamento_mensal_usd) > Number(PLANO_PILOTO.max_orcamento_ia_usd)) {
        await problema(route, 409, "Limite do plano Piloto (FIXTURE) atingido: orçamento de IA.", "limite_do_plano");
        return true;
      }
      ia.habilitada = Boolean(c.habilitada);
      ia.orcamento = String(c.orcamento_mensal_usd);
      if (c.aceite_politica) {
        ia.politica_versao = POLITICA_VERSAO;
        ia.aceita_em = "2026-11-24T12:00:00Z";
      }
      await json(route, configIa());
      return true;
    }
    if (p === "/api/v1/ia/perguntas" && m === "GET") {
      const limite = Number(req.url.searchParams.get("limite") ?? 30);
      await json(route, perguntas.slice(0, limite));
      return true;
    }
    if (p === "/api/v1/ia/perguntas" && m === "POST") {
      const c = corpo(req);
      const texto = String(c.pergunta ?? "");
      if (texto === PERGUNTA_LIMITE) {
        await problema(route, 429, "Muitas tentativas. Aguarde alguns minutos e tente novamente.", "limite_excedido", { "Retry-After": "3600" });
        return true;
      }
      if (!pode("ia.usar")) return semPermissao(route).then(() => true);
      if (!ia.habilitada) {
        await problema(route, 403, "O assistente IA não está habilitado nesta organização (aceite da política pelo administrador).", "ia_desabilitada");
        return true;
      }
      const resposta = respostaIa(novoId("c"), texto, (c.dossie_id as string | null) ?? null, ia.modo, "2026-11-24T13:00:00Z");
      perguntas.unshift(resposta);
      await json(route, resposta);
      return true;
    }
    const revisao = /^\/api\/v1\/ia\/perguntas\/([^/]+)\/revisao$/.exec(p);
    if (revisao && m === "POST") {
      if (!pode("ia.revisar")) return semPermissao(route).then(() => true);
      const alvo = perguntas.find((r) => r.id === revisao[1]);
      if (!alvo) return problema(route, 404, "Pergunta não encontrada.").then(() => true);
      Object.assign(alvo, { revisao_status: "revisada", revisao_nota: String(corpo(req).nota ?? "").trim() });
      await json(route, alvo);
      return true;
    }
    if (p === "/api/v1/ia/indexar" && m === "POST") {
      if (!pode("buscas.gerenciar")) return semPermissao(route).then(() => true);
      await json(route, { versoes: 5, indexadas: 3, sem_texto: 1, nao_suportadas: 1, falhas: 0 });
      return true;
    }

    // ---------------------------------------------------------------- conta da organização
    const minha = orgs[0]!;
    if (p === "/api/v1/organizacao/assinatura") {
      // simula a RLS: plano e uso só para a administração da organização
      if (!pode("organizacao.administrar")) return problema(route, 404, "Organização não encontrada.").then(() => true);
      await json(route, { ...assinatura(minha), encerramento_solicitado_em: conta.encerramento_solicitado_em });
      return true;
    }
    if (p === "/api/v1/organizacao/faturas") {
      if (!pode("organizacao.administrar")) return semPermissao(route).then(() => true);
      await json(route, faturas.filter((f) => f.organizacao_id === minha.id).sort((a, b) => b.mes_referencia.localeCompare(a.mes_referencia)));
      return true;
    }
    if (p === "/api/v1/organizacao/marca" && m === "GET") {
      await json(route, marca);
      return true;
    }
    if (p === "/api/v1/organizacao/marca" && m === "PUT") {
      if (!pode("organizacao.administrar")) return semPermissao(route).then(() => true);
      const c = corpo(req);
      Object.assign(marca, { nome_exibicao: c.nome_exibicao ?? null, cor_primaria: c.cor_primaria ?? null, atualizada_em: "2026-11-24T12:30:00Z" });
      await json(route, marca);
      return true;
    }
    if (p === "/api/v1/organizacao/marca/logo" && m === "GET") {
      // rota autenticada dos membros (não depende do portal público)
      if (!marca.tem_logo) return problema(route, 404, "A organização não tem logo.").then(() => true);
      await route.fulfill({ status: 200, contentType: "image/png", headers: { "X-Content-Type-Options": "nosniff" }, body: PNG_1X1 });
      return true;
    }
    if (p === "/api/v1/organizacao/marca/logo" && m === "PUT") {
      const dados = route.request().postDataBuffer() ?? Buffer.alloc(0);
      if (dados.length > 256 * 1024) return problema(route, 413, "Logo acima de 256 KB.").then(() => true);
      const png = dados.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const jpeg = dados[0] === 0xff && dados[1] === 0xd8 && dados[2] === 0xff;
      if (!png && !jpeg) return problema(route, 415, "Envie a logo em PNG ou JPEG.", "arquivo_recusado").then(() => true);
      if (!pode("organizacao.administrar")) return semPermissao(route).then(() => true);
      Object.assign(marca, { tem_logo: true, atualizada_em: "2026-11-24T12:40:00Z" });
      await json(route, marca);
      return true;
    }
    if (p === "/api/v1/organizacao/implantacao") {
      await json(route, [
        { etapa: "Município de referência", concluida: true, detalhe: "Define o território padrão de dados e alertas." },
        { etapa: "Cobertura territorial", concluida: false, detalhe: "Municípios adicionais acompanhados pela organização." },
        { etapa: "Equipe convidada", concluida: true, detalhe: "3 membro(s) ativo(s)." },
        { etapa: "Marca", concluida: Boolean(marca.atualizada_em), detalhe: "Nome de exibição, cor e logo usados no portal público." },
        { etapa: "Primeiro dossiê", concluida: true, detalhe: "Processo documental de uma emenda ou convênio." },
        { etapa: "Política de IA", concluida: ia.habilitada, detalhe: "Aceite da política e orçamento (opcional)." },
        { etapa: "Alertas", concluida: false, detalhe: "Ao menos uma assinatura de alerta (opcional)." },
      ]);
      return true;
    }
    if (p === "/api/v1/organizacao/exportacoes" && m === "GET") {
      if (!pode("organizacao.administrar")) return semPermissao(route).then(() => true);
      // cada leitura avança a exportação em andamento: pendente → processando → pronta
      for (const e of exportacoes) {
        if (e.status === "processando") {
          Object.assign(e, {
            status: "pronta",
            concluida_em: "2026-11-24T15:01:00Z",
            expira_em: "2099-12-01T15:01:00Z",
            tamanho_bytes: 314_572_800,
            sha256: "9a".repeat(32),
          });
        } else if (e.status === "pendente") e.status = "processando";
      }
      await json(route, exportacoes);
      return true;
    }
    if (p === "/api/v1/organizacao/exportacoes" && m === "POST") {
      if (!pode("organizacao.administrar")) return semPermissao(route).then(() => true);
      if (solicitacoesExportacao >= 3) {
        await problema(route, 429, "Muitas tentativas. Aguarde alguns minutos e tente novamente.", "limite_excedido", { "Retry-After": "7200" });
        return true;
      }
      if (exportacoes.some((e) => e.status === "pendente" || e.status === "processando")) {
        await problema(route, 409, "Já há uma exportação em andamento.", "exportacao_em_andamento");
        return true;
      }
      solicitacoesExportacao += 1;
      const nova = {
        id: novoId("e7"),
        status: "pendente",
        solicitada_em: "2026-11-24T15:00:00Z",
        concluida_em: null,
        expira_em: null,
        tamanho_bytes: null,
        sha256: null,
        erro: null,
      };
      exportacoes.unshift(nova);
      await json(route, nova, 202);
      return true;
    }
    const arquivoExportacao = /^\/api\/v1\/organizacao\/exportacoes\/([^/]+)\/arquivo$/.exec(p);
    if (arquivoExportacao) {
      const alvo = exportacoes.find((e) => e.id === arquivoExportacao[1] && e.status === "pronta");
      if (!alvo) return problema(route, 404, "Exportação inexistente, ainda não pronta ou expirada.").then(() => true);
      await route.fulfill({
        status: 200,
        contentType: "application/zip",
        headers: { "Content-Disposition": 'attachment; filename="virtusgov-exportacao-20261123.zip"', "Cache-Control": "no-store" },
        body: Buffer.from("PK\u0005\u0006" + "\u0000".repeat(18), "binary"),
      });
      return true;
    }
    if (p === "/api/v1/organizacao/exportacao") {
      if (!pode("organizacao.administrar")) return semPermissao(route).then(() => true);
      if (opcoes.exportacaoGrande) {
        await problema(
          route,
          413,
          "Exportação acima de 200 MB: use a exportação em segundo plano (POST /organizacao/exportacoes).",
          "exportacao_grande",
        );
        return true;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/zip",
        headers: { "Content-Disposition": 'attachment; filename="virtusgov-exportacao-20261124.zip"', "Cache-Control": "no-store" },
        body: Buffer.from("PK\u0005\u0006" + "\u0000".repeat(18), "binary"),
      });
      return true;
    }
    if (p === "/api/v1/organizacao/encerramento" && m === "POST") {
      if (!pode("organizacao.administrar")) return semPermissao(route).then(() => true);
      if (corpo(req).confirmacao !== SLUG_FIXTURE) {
        await problema(route, 422, "Confirmação incorreta: digite o identificador da organização.");
        return true;
      }
      conta.encerramento_solicitado_em = "2026-11-24T14:00:00Z";
      await json(route, {
        solicitado_em: conta.encerramento_solicitado_em,
        encerrada_em: null,
        expurgo_apos: null,
        mensagem:
          "Encerramento solicitado. A administração da plataforma confirmará; exporte os dados antes. Nada é apagado antes do fim da retenção dos documentos.",
      });
      return true;
    }

    // ---------------------------------------------------------------- publicações
    if (p === "/api/v1/publicacoes" && m === "GET") {
      await json(route, publicacoes.map(semAutor));
      return true;
    }
    if (p === "/api/v1/publicacoes" && m === "POST") {
      if (!pode("portal.publicar")) return semPermissao(route).then(() => true);
      const c = corpo(req);
      if (!DOSSIES_FIXTURE.some((d) => d.id === c.dossie_id)) return problema(route, 404, "Dossiê não encontrado.").then(() => true);
      const nova: Pub = {
        ...publicacao(novoId("b"), String(c.titulo), "rascunho", {
          criada_em: "2026-11-24T15:00:00Z",
          preparada_por_id: ID_USUARIO_FIXTURE,
          preparada_por: "Usuária Fixture",
        }),
        autor: "eu",
      };
      publicacoes.unshift(nova);
      await json(route, semAutor(nova), 201);
      return true;
    }
    const acaoPub = /^\/api\/v1\/publicacoes\/([^/]+)\/(enviar|aprovar|rejeitar|retirar)$/.exec(p);
    if (acaoPub && m === "POST") {
      const alvo = publicacoes.find((x) => x.id === acaoPub[1]);
      const acao = acaoPub[2];
      const nota = (corpo(req).nota as string | null | undefined) ?? null;
      if (acao === "enviar") {
        if (!pode("portal.publicar")) return semPermissao(route).then(() => true);
        if (!alvo || alvo.status !== "rascunho") {
          return problema(route, 409, "Publicação inexistente ou fora do estado de rascunho.").then(() => true);
        }
        Object.assign(alvo, { status: "em_revisao", enviada_em: "2026-11-24T15:10:00Z" });
      } else {
        if (!pode("portal.aprovar")) return semPermissao(route).then(() => true);
        const incompativel = () => problema(route, 409, "Publicação inexistente ou em estado incompatível.").then(() => true);
        if (!alvo) return incompativel();
        if (acao === "aprovar") {
          if (alvo.status !== "em_revisao") return incompativel();
          if (alvo.autor === "eu") {
            return problema(route, 403, "Quem preparou a publicação não pode aprová-la.", "aprovacao_pelo_autor").then(() => true);
          }
          Object.assign(alvo, {
            status: "publicada",
            revisada_em: "2026-11-24T15:20:00Z",
            publicada_em: "2026-11-24T15:20:00Z",
            nota_revisao: nota,
            revisada_por: "Usuária Fixture",
          });
        } else if (acao === "rejeitar") {
          if (alvo.status !== "em_revisao" || alvo.autor === "eu") return incompativel();
          Object.assign(alvo, { status: "rejeitada", revisada_em: "2026-11-24T15:20:00Z", nota_revisao: nota, revisada_por: "Usuária Fixture" });
        } else {
          if (alvo.status !== "publicada") return incompativel();
          Object.assign(alvo, { status: "retirada", retirada_em: "2026-11-24T15:30:00Z" });
        }
      }
      await json(route, semAutor(alvo!));
      return true;
    }

    // ---------------------------------------------------------------- portal e onboarding (sem login)
    const portal = /^\/api\/v1\/publico\/([^/]+)(\/logo)?$/.exec(p);
    if (portal) {
      if (decodeURIComponent(portal[1] ?? "") !== SLUG_FIXTURE) return problema(route, 404, "Portal não encontrado.").then(() => true);
      if (portal[2]) {
        await route.fulfill({ status: 200, contentType: "image/png", headers: { "X-Content-Type-Options": "nosniff" }, body: PNG_1X1 });
        return true;
      }
      await json(route, {
        nome: marca.nome_exibicao ?? minha.nome,
        tipo: minha.tipo,
        municipio_ibge: minha.municipio_ibge,
        cor_primaria: marca.cor_primaria ?? "#1a304c",
        tem_logo: true,
        publicacoes: publicadas(),
        aviso: AVISO_PORTAL,
      });
      return true;
    }
    if (p === "/api/v1/onboarding/solicitacoes" && m === "POST") {
      const c = corpo(req);
      if (String(c.instituicao ?? "").includes("LIMITE")) {
        await problema(route, 429, "Muitas tentativas. Aguarde alguns minutos e tente novamente.", "limite_excedido", { "Retry-After": "3600" });
        return true;
      }
      if (!c.consentimento) {
        await problema(route, 422, "É necessário consentir com o uso dos dados de contato para retorno.");
        return true;
      }
      if (!validarCnpj(String(c.cnpj ?? "")).ok) return problema(route, 422, "CNPJ inválido.", "cnpj_invalido").then(() => true);
      await json(route, { mensagem: MENSAGEM_ONBOARDING }, 202);
      return true;
    }

    // ---------------------------------------------------------------- administração da plataforma
    if (!p.startsWith("/api/v1/admin/")) return false;
    if (!opcoes.adminPlataforma) return semPermissao(route).then(() => true);
    if (p === "/api/v1/admin/planos") {
      await json(route, planos);
      return true;
    }
    const plano = /^\/api\/v1\/admin\/planos\/([^/]+)$/.exec(p);
    if (plano && m === "PUT") {
      const c = corpo(req) as unknown as PlanoFixture;
      if (c.codigo !== plano[1]) return problema(route, 422, "O código no corpo deve ser igual ao da rota.").then(() => true);
      const indice = planos.findIndex((x) => x.codigo === c.codigo);
      if (indice >= 0) planos[indice] = c;
      else planos.push(c);
      await json(route, c);
      return true;
    }
    if (p === "/api/v1/admin/organizacoes" && m === "GET") {
      await json(
        route,
        orgs.map(({ id, nome, tipo, slug, cnpj, municipio_ibge, status, criada_em }) => ({ id, nome, tipo, slug, cnpj, municipio_ibge, status, criada_em })),
      );
      return true;
    }
    const org = /^\/api\/v1\/admin\/organizacoes\/([^/]+)\/(assinatura|plano|status|faturas|encerramento)$/.exec(p);
    if (org) {
      const alvo = orgs.find((o) => o.id === org[1]);
      if (!alvo) return problema(route, 404, "Organização não encontrada.").then(() => true);
      const c = corpo(req);
      if (org[2] === "faturas" && m === "GET") {
        await json(
          route,
          faturas.filter((f) => f.organizacao_id === alvo.id).sort((a, b) => b.mes_referencia.localeCompare(a.mes_referencia)),
        );
        return true;
      }
      switch (org[2]) {
        case "assinatura":
          await json(route, assinatura(alvo));
          return true;
        case "plano": {
          if (String(c.motivo ?? "").trim().length < 3) return problema(route, 422, "Verifique os campos destacados.").then(() => true);
          if (!planos.some((x) => x.codigo === c.plano && x.ativo)) {
            return problema(route, 422, "PlanoComercial inexistente ou inativo.", "plano_invalido").then(() => true);
          }
          alvo.plano = String(c.plano);
          if (c.situacao_cobranca) alvo.cobranca = String(c.situacao_cobranca);
          await json(route, assinatura(alvo));
          return true;
        }
        case "status":
          if (alvo.status === "encerrada") return problema(route, 409, "Organização inexistente ou encerrada.").then(() => true);
          alvo.status = String(c.status);
          await json(route, assinatura(alvo));
          return true;
        case "faturas": {
          if (!String(c.mes_referencia ?? "").endsWith("-01")) {
            return problema(route, 422, "O mês de referência deve ser o dia 1 (AAAA-MM-01).").then(() => true);
          }
          if (faturas.some((f) => f.organizacao_id === alvo.id && f.mes_referencia === c.mes_referencia && f.status !== "cancelada")) {
            return problema(route, 409, "Já existe fatura ativa para este mês.").then(() => true);
          }
          const nova = {
            id: novoId("f"),
            organizacao_id: alvo.id,
            mes_referencia: String(c.mes_referencia),
            valor_brl: String(c.valor_brl),
            vencimento: String(c.vencimento),
            status: "aberta",
            paga_em: null,
            referencia_pagamento: null,
            observacao: (c.observacao as string | null) ?? null,
            criada_em: "2026-11-24T16:00:00Z",
          };
          faturas.push(nova);
          await json(route, nova, 201);
          return true;
        }
        default:
          if (!alvo.encerramento_solicitado_em || alvo.encerrada_em) {
            return problema(route, 409, "Encerramento não solicitado pela organização ou já executado.").then(() => true);
          }
          Object.assign(alvo, { status: "encerrada", encerrada_em: "2026-11-24T16:30:00Z", expurgo_apos: "2027-02-22" });
          await json(route, {
            solicitado_em: alvo.encerramento_solicitado_em,
            encerrada_em: alvo.encerrada_em,
            expurgo_apos: alvo.expurgo_apos,
            mensagem:
              "Organização encerrada: acesso bloqueado. Dados mantidos até a data de expurgo (maior retenção dos documentos ou prazo mínimo).",
          });
          return true;
      }
    }
    const fatura = /^\/api\/v1\/admin\/faturas\/([^/]+)$/.exec(p);
    if (fatura && m === "PATCH") {
      const alvo = faturas.find((f) => f.id === fatura[1] && f.status === "aberta");
      if (!alvo) return problema(route, 409, "Fatura inexistente ou já baixada/cancelada.").then(() => true);
      const c = corpo(req);
      Object.assign(alvo, {
        status: c.status,
        paga_em: c.status === "paga" ? "2026-11-24T16:10:00Z" : null,
        referencia_pagamento: (c.referencia_pagamento as string | null) ?? null,
      });
      await json(route, alvo);
      return true;
    }
    if (p === "/api/v1/admin/usuarios" && m === "GET") {
      const busca = (req.url.searchParams.get("busca") ?? "").toLowerCase();
      const apos = req.url.searchParams.get("apos");
      const limite = Number(req.url.searchParams.get("limite") ?? 50);
      if (busca && busca.length < 2) return problema(route, 422, "Verifique os campos destacados.").then(() => true);
      const lista = usuarios
        .filter((u) => !busca || u.email.includes(busca) || u.nome.toLowerCase().includes(busca))
        .filter((u) => !apos || u.email > apos)
        .sort((a, b) => a.email.localeCompare(b.email))
        .slice(0, limite);
      await json(route, lista);
      return true;
    }
    const usuario = /^\/api\/v1\/admin\/usuarios\/([^/]+)\/(status|mfa\/redefinir)$/.exec(p);
    if (usuario) {
      const alvo = usuarios.find((u) => u.id === usuario[1]);
      if (usuario[2] === "status" && m === "PATCH") {
        if (usuario[1] === ID_USUARIO_FIXTURE) return problema(route, 409, "Você não pode alterar o próprio status.").then(() => true);
        if (!alvo) return problema(route, 404, "Usuário não encontrado.").then(() => true);
        alvo.status = String(corpo(req).status);
        await route.fulfill({ status: 204, body: "" });
        return true;
      }
      if (usuario[2] === "mfa/redefinir" && m === "POST") {
        if (!alvo) return problema(route, 404, "Usuário não encontrado.").then(() => true);
        alvo.mfa_ativo = false;
        await route.fulfill({ status: 204, body: "" });
        return true;
      }
    }
    if (p === "/api/v1/admin/solicitacoes") {
      await json(route, solicitacoes);
      return true;
    }
    const decisao = /^\/api\/v1\/admin\/solicitacoes\/([^/]+)\/decisao$/.exec(p);
    if (decisao && m === "POST") {
      const alvo = solicitacoes.find((s) => s.id === decisao[1] && s.status === "pendente");
      if (!alvo) return problema(route, 409, "Solicitação inexistente ou já decidida.").then(() => true);
      const c = corpo(req);
      if (c.decisao === "aprovar") {
        if (!c.slug) return problema(route, 422, "Informe o identificador (slug) da nova organização.").then(() => true);
        if (orgs.some((o) => o.slug === c.slug)) return problema(route, 409, "Já existe organização com este slug.").then(() => true);
        alvo.organizacao_id = novoId("a");
      }
      Object.assign(alvo, {
        status: c.decisao === "aprovar" ? "aprovada" : "rejeitada",
        decidida_em: "2026-11-24T16:20:00Z",
        nota_decisao: (c.nota as string | null) ?? null,
      });
      await json(route, alvo);
      return true;
    }
    if (p === "/api/v1/admin/operacao") {
      await json(route, {
        gerado_em: "2026-11-24T16:40:00Z",
        banco: {
          banco_bytes: 48_234_496,
          maiores_tabelas: [
            { tabela: "public_data.municipalities", bytes: 2_457_600 },
            { tabela: "audit.events", bytes: 1_048_576 },
          ],
          fila: { succeeded: 120, queued: 2 },
          fila_mais_antiga_segundos: 42,
          leases_vencidos: 0,
          dead_letters_7d: 1,
          fontes: [
            { codigo: "ibge.localidades", ultima_ok: "2026-11-24T04:05:12Z", ultima_falha: null, falhas_24h: 0 },
            { codigo: "pncp.consulta", ultima_ok: "2026-11-24T05:10:00Z", ultima_falha: "2026-11-24T06:00:00Z", falhas_24h: 3 },
          ],
          alertas: { enviado: 10, falhou: 0 },
          ia_gasto_mes_usd: 12.5,
          organizacoes: { ativa: 2, suspensa: 1 },
        },
        processo_api: { p95_ms: 180, amostras: 512 },
        limites_sugeridos: {
          "alertas.falhou": "> 0: verificar SMTP/WAHA",
          dead_letters_7d: "> 0 exige análise do último erro do job",
          fila_mais_antiga_segundos: "> 1800 indica worker parado ou sobrecarregado",
          "fontes.falhas_24h": "> 2 por fonte: verificar contrato/limite da fonte",
          leases_vencidos: "> 0 por mais de 10 min indica worker que caiu no meio de um job",
          p95_ms: "> 1500 em rotas de consulta: investigar queries lentas",
        },
      });
      return true;
    }
    return false;
  };
}
