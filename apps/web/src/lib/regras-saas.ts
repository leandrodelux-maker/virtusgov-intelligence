import { validarCnpj } from "./cnpj";
import { dataIsoValida } from "./formatacao";
import { compararDecimais, converterValorBrasileiro, percentualDecimal } from "./valores";

/**
 * Administração SaaS, conta da organização, publicações do portal e solicitação de acesso
 * (etapa 14): rótulos, validação no cliente e leitura da projeção publicada, espelhando o
 * contrato (packages/contracts) e apps/api/src/virtusgov/api/routes/saas.py. O servidor
 * continua sendo a regra final (422, 403, 409 `limite_do_plano`, 429).
 *
 * Só importa módulos puros: testado diretamente pelo Playwright (e2e/*-saas.spec.ts).
 */

type Variante = "sucesso" | "aviso" | "erro" | "info" | "neutro";
export interface Rotulo {
  rotulo: string;
  variante: Variante;
}

function rotulo(mapa: Record<string, Rotulo>, valor: string): Rotulo {
  return mapa[valor] ?? { rotulo: valor, variante: "neutro" };
}

// ------------------------------------------------------------------ rótulos

const SITUACOES_COBRANCA: Record<string, Rotulo> = {
  teste: { rotulo: "Em teste", variante: "info" },
  em_dia: { rotulo: "Em dia", variante: "sucesso" },
  pendente: { rotulo: "Pagamento pendente", variante: "aviso" },
  inadimplente: { rotulo: "Inadimplente", variante: "erro" },
  isento: { rotulo: "Isento", variante: "neutro" },
};
/** MudancaPlanoIn.situacao_cobranca (enum do contrato). */
export const OPCOES_SITUACAO_COBRANCA = ["teste", "em_dia", "pendente", "inadimplente", "isento"] as const;
export type SituacaoCobranca = (typeof OPCOES_SITUACAO_COBRANCA)[number];

export function descreverSituacaoCobranca(valor: string): Rotulo {
  return rotulo(SITUACOES_COBRANCA, valor);
}

const STATUS_ORGANIZACAO: Record<string, Rotulo> = {
  ativa: { rotulo: "Ativa", variante: "sucesso" },
  suspensa: { rotulo: "Suspensa", variante: "aviso" },
  encerrada: { rotulo: "Encerrada", variante: "neutro" },
};

export function descreverStatusOrganizacao(valor: string): Rotulo {
  return rotulo(STATUS_ORGANIZACAO, valor);
}

const STATUS_EXPORTACAO: Record<string, Rotulo> = {
  pendente: { rotulo: "Na fila", variante: "info" },
  processando: { rotulo: "Gerando o pacote", variante: "info" },
  pronta: { rotulo: "Pronta para baixar", variante: "sucesso" },
  falha: { rotulo: "Falhou", variante: "erro" },
  expirada: { rotulo: "Expirada", variante: "neutro" },
};

/**
 * Situação da exportação em segundo plano. "pronta" com validade vencida (relógio de quem
 * consulta) é tratada como expirada: o servidor já não entrega o arquivo.
 */
export function descreverStatusExportacao(exportacao: { status: string; expira_em: string | null }, agoraMs: number): Rotulo {
  if (exportacao.status === "pronta" && !exportacaoDisponivel(exportacao, agoraMs)) return STATUS_EXPORTACAO.expirada!;
  return rotulo(STATUS_EXPORTACAO, exportacao.status);
}

/** Pronta e dentro da validade (7 dias a partir da conclusão). */
export function exportacaoDisponivel(exportacao: { status: string; expira_em: string | null }, agoraMs: number): boolean {
  if (exportacao.status !== "pronta" || !exportacao.expira_em) return false;
  const expira = Date.parse(exportacao.expira_em);
  return Number.isFinite(expira) && expira > agoraMs;
}

/** Alguma exportação ainda em andamento (a lista é relida enquanto houver). */
export function exportacaoEmAndamento(lista: readonly { status: string }[]): boolean {
  return lista.some((e) => e.status === "pendente" || e.status === "processando");
}

const STATUS_USUARIO: Record<string, Rotulo> = {
  ativo: { rotulo: "Ativo", variante: "sucesso" },
  bloqueado: { rotulo: "Bloqueado", variante: "erro" },
};

/** Status da conta de usuário (core.users.status: ativo | bloqueado). */
export function descreverStatusUsuario(valor: string): Rotulo {
  return rotulo(STATUS_USUARIO, valor);
}

/** Busca de usuários (GET /admin/usuarios?busca=): vazia = todos; senão 2 a 120 caracteres. */
export function validarBuscaUsuarios(valor: string): { busca: string; erro?: string } {
  const busca = valor.trim().replace(/\s+/g, " ");
  if (!busca) return { busca: "" };
  if (busca.length < 2) return { busca, erro: "Informe ao menos 2 caracteres." };
  if (busca.length > 120) return { busca, erro: "Use no máximo 120 caracteres." };
  return { busca };
}

const STATUS_FATURA: Record<string, Rotulo> = {
  aberta: { rotulo: "Aberta", variante: "info" },
  paga: { rotulo: "Paga", variante: "sucesso" },
  cancelada: { rotulo: "Cancelada", variante: "neutro" },
};

/** Status da fatura; "Aberta — vencida" quando o vencimento já passou (data de Brasília). */
export function descreverStatusFatura(fatura: { status: string; vencimento: string }, hoje: string): Rotulo {
  if (fatura.status === "aberta" && fatura.vencimento < hoje) {
    return { rotulo: "Aberta — vencida", variante: "erro" };
  }
  return rotulo(STATUS_FATURA, fatura.status);
}

const STATUS_PUBLICACAO: Record<string, Rotulo & { descricao: string }> = {
  rascunho: {
    rotulo: "Rascunho",
    variante: "neutro",
    descricao: "Projeção congelada a partir do dossiê; ainda não enviada à revisão.",
  },
  em_revisao: {
    rotulo: "Em revisão",
    variante: "aviso",
    descricao: "Aguardando aprovação de outra pessoa com permissão de aprovar (quatro olhos).",
  },
  publicada: {
    rotulo: "Publicada",
    variante: "sucesso",
    descricao: "Visível no portal público da organização.",
  },
  rejeitada: {
    rotulo: "Rejeitada",
    variante: "erro",
    descricao: "Não publicada. Para corrigir, prepare um novo rascunho a partir do dossiê.",
  },
  retirada: {
    rotulo: "Retirada do portal",
    variante: "neutro",
    descricao: "Foi publicada e depois retirada; não aparece mais no portal.",
  },
};

export function descreverStatusPublicacao(valor: string): Rotulo & { descricao: string } {
  return STATUS_PUBLICACAO[valor] ?? { rotulo: valor, variante: "neutro", descricao: "" };
}

const STATUS_SOLICITACAO: Record<string, Rotulo> = {
  pendente: { rotulo: "Pendente", variante: "aviso" },
  aprovada: { rotulo: "Aprovada", variante: "sucesso" },
  rejeitada: { rotulo: "Rejeitada", variante: "neutro" },
};

export function descreverStatusSolicitacao(valor: string): Rotulo {
  return rotulo(STATUS_SOLICITACAO, valor);
}

/** Tipos de organização (enum TipoOrganizacao do contrato). */
export const TIPOS_ORGANIZACAO = [
  { valor: "prefeitura", rotulo: "Prefeitura" },
  { valor: "fundo", rotulo: "Fundo" },
  { valor: "secretaria", rotulo: "Secretaria" },
  { valor: "camara", rotulo: "Câmara" },
  { valor: "consorcio", rotulo: "Consórcio" },
  { valor: "outro", rotulo: "Outro" },
] as const;
export type TipoOrganizacao = (typeof TIPOS_ORGANIZACAO)[number]["valor"];

export function rotuloTipo(valor: string): string {
  return TIPOS_ORGANIZACAO.find((t) => t.valor === valor)?.rotulo ?? valor;
}

// ------------------------------------------------------------------ uso vs. limite do plano

export interface UsoPlano {
  membros: number;
  convites_pendentes: number;
  dossies: number;
  armazenamento_mb: string;
  assinaturas_alerta: number;
  orcamento_ia_usd: string;
}

export interface LimitesPlano {
  max_membros: number;
  max_dossies: number;
  max_armazenamento_mb: number;
  max_assinaturas_alerta: number;
  max_orcamento_ia_usd: string;
}

export interface ItemUso {
  chave: "membros" | "dossies" | "armazenamento" | "alertas" | "orcamento_ia";
  rotulo: string;
  /** Valores como texto (exatos), na unidade do item. */
  uso: string;
  limite: string;
  unidade: "inteiro" | "mb" | "usd";
  /** Percentual inteiro (para a barra); null quando o limite é zero. */
  percentual: number | null;
  acima: boolean;
  nota?: string;
}

function item(
  chave: ItemUso["chave"],
  rotuloItem: string,
  uso: string | number,
  limite: string | number,
  unidade: ItemUso["unidade"],
  nota?: string,
): ItemUso {
  const comparacao = compararDecimais(uso, limite);
  return {
    chave,
    rotulo: rotuloItem,
    uso: String(uso),
    limite: String(limite),
    unidade,
    percentual: percentualDecimal(uso, limite),
    acima: comparacao === 1,
    nota,
  };
}

/**
 * Itens de uso do plano, na mesma regra de `_acima` do servidor (uso > limite). O orçamento de
 * IA comparado é o orçamento mensal CONFIGURADO (não o gasto), como no servidor.
 */
export function itensDeUso(uso: UsoPlano, plano: LimitesPlano): ItemUso[] {
  return [
    item(
      "membros",
      "Membros ativos",
      uso.membros,
      plano.max_membros,
      "inteiro",
      uso.convites_pendentes > 0
        ? `${uso.convites_pendentes} ${uso.convites_pendentes === 1 ? "convite pendente" : "convites pendentes"}: ao convidar, membros ativos + convites pendentes contam para o limite.`
        : undefined,
    ),
    item("dossies", "Dossiês", uso.dossies, plano.max_dossies, "inteiro"),
    item("armazenamento", "Armazenamento de documentos", uso.armazenamento_mb, plano.max_armazenamento_mb, "mb"),
    item("alertas", "Assinaturas de alerta", uso.assinaturas_alerta, plano.max_assinaturas_alerta, "inteiro"),
    item(
      "orcamento_ia",
      "Orçamento mensal de IA configurado",
      uso.orcamento_ia_usd,
      plano.max_orcamento_ia_usd,
      "usd",
      "Valor definido em Assistente IA › Configuração; o gasto real do mês aparece lá.",
    ),
  ];
}

// ------------------------------------------------------------------ marca

export const COR_HEX = /^#[0-9a-fA-F]{6}$/;
/** Cor padrão quando a organização não define a sua: teal da marca VirtusGov (4,8:1 com branco). */
export const COR_PADRAO_MARCA = "#087e8b";

function canal(valor: number): number {
  const c = valor / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Luminância relativa (WCAG 2.x) de uma cor #RRGGBB. */
export function luminancia(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * canal((n >> 16) & 255) + 0.7152 * canal((n >> 8) & 255) + 0.0722 * canal(n & 255);
}

/** Razão de contraste WCAG entre duas cores #RRGGBB (1 a 21). */
export function razaoContraste(a: string, b: string): number {
  const [maior, menor] = [luminancia(a), luminancia(b)].sort((x, y) => y - x) as [number, number];
  return (maior + 0.05) / (menor + 0.05);
}

/** "4,52:1" — truncado em 2 casas (nunca arredonda para cima um contraste insuficiente). */
export function formatarRazao(razao: number): string {
  const truncado = Math.floor(razao * 100) / 100;
  return `${truncado.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}:1`;
}

export interface AvaliacaoCor {
  contrasteBranco: number;
  /** ≥ 4,5:1 com texto branco (AA para texto normal). */
  brancoAA: boolean;
  /** ≥ 3:1 com texto branco (AA só para texto grande e elementos gráficos). */
  brancoAAGrande: boolean;
  /** Cor de texto com melhor contraste sobre a cor (branco ou preto; sempre ≥ 4,5:1). */
  textoLegivel: "#ffffff" | "#000000";
}

export function avaliarCor(hex: string): AvaliacaoCor | null {
  if (!COR_HEX.test(hex)) return null;
  const branco = razaoContraste(hex, "#ffffff");
  const preto = razaoContraste(hex, "#000000");
  return {
    contrasteBranco: branco,
    brancoAA: branco >= 4.5,
    brancoAAGrande: branco >= 3,
    textoLegivel: branco >= 4.5 || branco >= preto ? "#ffffff" : "#000000",
  };
}

export interface CorpoMarca {
  nome_exibicao: string | null;
  cor_primaria: string | null;
}

/** MarcaIn: nome 3–120 (vazio = sem nome de exibição) e cor #RRGGBB (vazio = padrão). */
export function validarMarca(brutos: { nome: string; cor: string }): {
  erros: { nome?: string; cor?: string };
  dados?: CorpoMarca;
} {
  const erros: { nome?: string; cor?: string } = {};
  const nome = brutos.nome.trim();
  const cor = brutos.cor.trim();
  if (nome && (nome.length < 3 || nome.length > 120)) {
    erros.nome = "O nome de exibição deve ter de 3 a 120 caracteres (ou ficar vazio).";
  }
  if (cor && !COR_HEX.test(cor)) erros.cor = "Use o formato #RRGGBB (ex.: #087E8B).";
  if (erros.nome || erros.cor) return { erros };
  return { erros, dados: { nome_exibicao: nome || null, cor_primaria: cor ? cor.toLowerCase() : null } };
}

export const LOGO_MAX_BYTES = 256 * 1024;

/** Tipo pela assinatura do arquivo (como o servidor): PNG ou JPEG; outro → null. */
export function tipoImagemPorAssinatura(inicio: Uint8Array): "image/png" | "image/jpeg" | null {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((byte, i) => inicio[i] === byte)) return "image/png";
  if (inicio[0] === 0xff && inicio[1] === 0xd8 && inicio[2] === 0xff) return "image/jpeg";
  return null;
}

/** Logo: até 256 KB, PNG ou JPEG (conferido pela assinatura dos primeiros bytes). */
export function validarLogo(arquivo: { size: number } | null | undefined, inicio?: Uint8Array): string | undefined {
  if (!arquivo) return "Escolha o arquivo da logo.";
  if (arquivo.size === 0) return "O arquivo está vazio.";
  if (arquivo.size > LOGO_MAX_BYTES) return "A logo deve ter no máximo 256 KB.";
  if (inicio && !tipoImagemPorAssinatura(inicio)) return "Envie a logo em PNG ou JPEG.";
  return undefined;
}

// ------------------------------------------------------------------ identificadores e motivos

export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function slugValido(valor: string): boolean {
  return valor.length <= 80 && SLUG_RE.test(valor);
}

/** Sugestão de identificador a partir do nome ("Fundo Municipal de Saúde" → "fundo-municipal-de-saude"). */
export function sugerirSlug(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export function validarSlug(valor: string): string | undefined {
  const slug = valor.trim();
  if (!slug) return "Informe o identificador (slug).";
  if (!slugValido(slug)) return "Use só letras minúsculas sem acento, números e hífens (ex.: fms-moipora), até 80 caracteres.";
  return undefined;
}

/** Motivo obrigatório (MudancaPlanoIn/StatusOrganizacaoIn): 3 a 500 caracteres. */
export function validarMotivo(valor: string): string | undefined {
  const motivo = valor.trim();
  if (motivo.length < 3) return "Informe o motivo (ao menos 3 caracteres); ele fica no histórico e na auditoria.";
  if (motivo.length > 500) return "O motivo deve ter no máximo 500 caracteres.";
  return undefined;
}

// ------------------------------------------------------------------ faturas (BRL)

export const FATURA_VALOR_MAXIMO = "10000000.00";

export interface CorpoFatura {
  mes_referencia: string;
  valor_brl: string;
  vencimento: string;
  observacao: string | null;
}

/** FaturaIn: mês (AAAA-MM → AAAA-MM-01), valor em reais > 0 e ≤ 10 milhões, vencimento e observação. */
export function validarFatura(brutos: { mes: string; valor: string; vencimento: string; observacao: string }): {
  erros: Partial<Record<"mes" | "valor" | "vencimento" | "observacao", string>>;
  dados?: CorpoFatura;
} {
  const erros: Partial<Record<"mes" | "valor" | "vencimento" | "observacao", string>> = {};
  const mes = brutos.mes.trim();
  const mesReferencia = /^\d{4}-\d{2}$/.test(mes) ? `${mes}-01` : "";
  if (!mesReferencia || !dataIsoValida(mesReferencia)) erros.mes = "Informe o mês de referência (mês e ano).";
  const valor = converterValorBrasileiro(brutos.valor);
  if (!valor.ok) erros.valor = valor.erro;
  else if (compararDecimais(valor.valor, FATURA_VALOR_MAXIMO) === 1) erros.valor = "Valor acima do limite aceito (R$ 10.000.000,00).";
  const vencimento = brutos.vencimento.trim();
  if (!dataIsoValida(vencimento)) erros.vencimento = "Informe a data de vencimento.";
  const observacao = brutos.observacao.trim();
  if (observacao.length > 1000) erros.observacao = "A observação deve ter no máximo 1000 caracteres.";
  if (Object.keys(erros).length > 0 || !valor.ok) return { erros };
  return {
    erros,
    dados: { mes_referencia: mesReferencia, valor_brl: valor.valor, vencimento, observacao: observacao || null },
  };
}

// ------------------------------------------------------------------ planos

export interface BrutosPlano {
  codigo: string;
  nome: string;
  descricao: string;
  max_membros: string;
  max_dossies: string;
  max_armazenamento_mb: string;
  max_assinaturas_alerta: string;
  max_orcamento_ia_usd: string;
  preco_mensal_brl: string;
  ativo: boolean;
}

export interface CorpoPlano {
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

const LIMITES_INTEIROS = {
  max_membros: [1, 100_000],
  max_dossies: [0, 1_000_000],
  max_armazenamento_mb: [0, 10_000_000],
  max_assinaturas_alerta: [0, 100_000],
} as const;

/** PlanoComercialIn: código, nome, limites inteiros nas faixas do contrato, orçamento USD e preço BRL. */
export function validarPlano(brutos: BrutosPlano): { erros: Partial<Record<keyof BrutosPlano, string>>; dados?: CorpoPlano } {
  const erros: Partial<Record<keyof BrutosPlano, string>> = {};
  const codigo = brutos.codigo.trim();
  if (!/^[a-z][a-z0-9_]{2,30}$/.test(codigo)) {
    erros.codigo = "Código: 3 a 31 caracteres, começando por letra minúscula (a-z, 0-9 e _).";
  }
  const nome = brutos.nome.trim();
  if (nome.length < 3 || nome.length > 80) erros.nome = "O nome deve ter de 3 a 80 caracteres.";
  const descricao = brutos.descricao.trim();
  if (descricao.length > 500) erros.descricao = "A descrição deve ter no máximo 500 caracteres.";
  const inteiros: Partial<Record<keyof typeof LIMITES_INTEIROS, number>> = {};
  for (const [campo, [minimo, maximo]] of Object.entries(LIMITES_INTEIROS) as [keyof typeof LIMITES_INTEIROS, readonly [number, number]][]) {
    const texto = brutos[campo].trim();
    const numero = /^\d{1,8}$/.test(texto) ? Number(texto) : Number.NaN;
    if (!Number.isInteger(numero) || numero < minimo || numero > maximo) {
      erros[campo] = `Informe um número inteiro de ${minimo.toLocaleString("pt-BR")} a ${maximo.toLocaleString("pt-BR")}.`;
    } else {
      inteiros[campo] = numero;
    }
  }
  const orcamento = converterValorBrasileiro(brutos.max_orcamento_ia_usd, { permitirZero: true });
  if (!orcamento.ok) erros.max_orcamento_ia_usd = orcamento.erro;
  else if (compararDecimais(orcamento.valor, "100000.00") === 1) erros.max_orcamento_ia_usd = "Máximo de US$ 100.000,00.";
  let preco: string | null = null;
  if (brutos.preco_mensal_brl.trim()) {
    const valor = converterValorBrasileiro(brutos.preco_mensal_brl, { permitirZero: true });
    if (!valor.ok) erros.preco_mensal_brl = valor.erro;
    else preco = valor.valor;
  }
  if (Object.keys(erros).length > 0 || !orcamento.ok) return { erros };
  return {
    erros,
    dados: {
      codigo,
      nome,
      descricao: descricao || null,
      max_membros: inteiros.max_membros ?? 1,
      max_dossies: inteiros.max_dossies ?? 0,
      max_armazenamento_mb: inteiros.max_armazenamento_mb ?? 0,
      max_assinaturas_alerta: inteiros.max_assinaturas_alerta ?? 0,
      max_orcamento_ia_usd: orcamento.valor,
      preco_mensal_brl: preco,
      ativo: brutos.ativo,
    },
  };
}

// ------------------------------------------------------------------ solicitação de acesso

export interface BrutosSolicitacao {
  instituicao: string;
  tipo: string;
  cnpj: string;
  municipio_ibge: string;
  contato_nome: string;
  contato_email: string;
  mensagem: string;
  consentimento: boolean;
}

export interface CorpoSolicitacao {
  instituicao: string;
  tipo: TipoOrganizacao;
  cnpj: string;
  municipio_ibge: string | null;
  contato_nome: string;
  contato_email: string;
  mensagem: string | null;
  consentimento: true;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** SolicitacaoIn: CNPJ com dígitos verificadores, município de 7 dígitos e consentimento obrigatório. */
export function validarSolicitacao(brutos: BrutosSolicitacao): {
  erros: Partial<Record<keyof BrutosSolicitacao, string>>;
  dados?: CorpoSolicitacao;
} {
  const erros: Partial<Record<keyof BrutosSolicitacao, string>> = {};
  const instituicao = brutos.instituicao.trim();
  if (instituicao.length < 3 || instituicao.length > 200) erros.instituicao = "Informe o nome da instituição (3 a 200 caracteres).";
  const tipo = TIPOS_ORGANIZACAO.find((t) => t.valor === brutos.tipo)?.valor;
  if (!tipo) erros.tipo = "Escolha o tipo de instituição.";
  const cnpj = validarCnpj(brutos.cnpj);
  if (!cnpj.ok) erros.cnpj = cnpj.erro;
  const municipio = brutos.municipio_ibge.trim();
  if (municipio && !/^\d{7}$/.test(municipio)) erros.municipio_ibge = "O código IBGE do município tem 7 dígitos.";
  const contato = brutos.contato_nome.trim();
  if (contato.length < 3 || contato.length > 120) erros.contato_nome = "Informe o nome do contato (3 a 120 caracteres).";
  const email = brutos.contato_email.trim();
  if (!EMAIL_RE.test(email) || email.length > 254) erros.contato_email = "Informe um e-mail válido.";
  const mensagem = brutos.mensagem.trim();
  if (mensagem.length > 2000) erros.mensagem = "A mensagem deve ter no máximo 2000 caracteres.";
  if (!brutos.consentimento) erros.consentimento = "É necessário consentir com o uso dos dados de contato para o retorno.";
  if (Object.keys(erros).length > 0 || !tipo || !cnpj.ok) return { erros };
  return {
    erros,
    dados: {
      instituicao,
      tipo,
      cnpj: cnpj.cnpj,
      municipio_ibge: municipio || null,
      contato_nome: contato,
      contato_email: email,
      mensagem: mensagem || null,
      consentimento: true,
    },
  };
}

// ------------------------------------------------------------------ projeção publicada

/**
 * Projeção de um resumo de dossiê (lista branca congelada pelo servidor em `_projecao_dossie`).
 * O contrato a declara como objeto livre; aqui só os campos conhecidos são lidos, com tipo
 * conferido. A MESMA leitura alimenta a prévia interna e o portal público: o que a equipe
 * revisa é exatamente o que o portal exibe. Campo ausente ≠ zero ("Não informado").
 */
export interface ProjecaoLida {
  titulo: string | null;
  exercicio: number | null;
  emenda: { codigo: string; ano: number | null } | null;
  planoStatus: string | null;
  elegibilidade: { despesa: string; situacao: string }[];
  pagamentoFederalBrl: string | null;
  ressalvas: string[];
  fontes: string[];
  observacao: string | null;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor : null;
}

function inteiro(valor: unknown): number | null {
  return typeof valor === "number" && Number.isInteger(valor) ? valor : null;
}

function objeto(valor: unknown): Record<string, unknown> | null {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : null;
}

function textos(valor: unknown): string[] {
  return Array.isArray(valor) ? valor.flatMap((v) => (texto(v) ? [v as string] : [])) : [];
}

export function lerProjecao(projecao: unknown): ProjecaoLida {
  const p = objeto(projecao) ?? {};
  const emenda = objeto(p.emenda);
  const codigoEmenda = emenda ? (texto(emenda.codigo) ?? (typeof emenda.codigo === "number" ? String(emenda.codigo) : null)) : null;
  const pago = texto(p.pagamento_federal_brl);
  return {
    titulo: texto(p.titulo),
    exercicio: inteiro(p.exercicio),
    emenda: codigoEmenda ? { codigo: codigoEmenda, ano: inteiro(emenda?.ano) } : null,
    planoStatus: texto(objeto(p.plano_de_trabalho)?.status),
    elegibilidade: Array.isArray(p.elegibilidade)
      ? p.elegibilidade.flatMap((linha) => {
          const o = objeto(linha);
          const despesa = texto(o?.despesa);
          const situacao = texto(o?.situacao);
          return despesa && situacao ? [{ despesa, situacao }] : [];
        })
      : [],
    pagamentoFederalBrl: pago && /^-?\d+(\.\d+)?$/.test(pago.trim()) ? pago.trim() : null,
    ressalvas: textos(p.ressalvas),
    fontes: textos(p.fontes),
    observacao: texto(p.observacao),
  };
}

// ------------------------------------------------------------------ linha do tempo da publicação

export interface MarcoPublicacao {
  rotulo: string;
  instante: string | null;
  concluido: boolean;
}

/**
 * Marcos do fluxo rascunho → revisão → decisão → (retirada). Marcos futuros ficam pendentes
 * (instante null); a decisão mostra "Aprovada e publicada" ou "Rejeitada" conforme o status.
 */
export function linhaDoTempoPublicacao(p: {
  status: string;
  criada_em: string;
  enviada_em: string | null;
  revisada_em: string | null;
  publicada_em: string | null;
  retirada_em: string | null;
}): MarcoPublicacao[] {
  const marcos: MarcoPublicacao[] = [
    { rotulo: "Rascunho preparado", instante: p.criada_em, concluido: true },
    { rotulo: "Enviada à revisão", instante: p.enviada_em, concluido: Boolean(p.enviada_em) },
  ];
  if (p.status === "rejeitada") {
    marcos.push({ rotulo: "Rejeitada na revisão", instante: p.revisada_em, concluido: true });
    return marcos;
  }
  marcos.push({
    rotulo: "Aprovada por outra pessoa e publicada",
    instante: p.publicada_em,
    concluido: Boolean(p.publicada_em),
  });
  if (p.retirada_em || p.status === "retirada") {
    marcos.push({ rotulo: "Retirada do portal", instante: p.retirada_em, concluido: true });
  }
  return marcos;
}

// ------------------------------------------------------------------ métricas de operação

/**
 * Leitura de GET /admin/operacao (`banco` e `processo_api` são objetos livres no contrato).
 * Só números conhecidos são lidos; ausência ≠ zero (null). Os limites para destacar um indicador
 * seguem `limites_sugeridos`, cujo texto vem da própria API e é exibido ao lado.
 */
export interface IndicadorOperacao {
  chave: string;
  rotulo: string;
  valor: number | null;
  /** Texto do limite sugerido devolvido pela API (quando houver). */
  limite: string | null;
  acimaDoSugerido: boolean;
}

export function numeroOuNulo(valor: unknown): number | null {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  if (typeof valor === "string" && /^-?\d+(\.\d+)?$/.test(valor.trim())) return Number(valor);
  return null;
}

/** Contagens por status ({status: n}) em ordem alfabética; valores não numéricos descartados. */
/** Status da fila `ingestion.jobs` (CHECK da migração 0001) em português; desconhecido: a chave. */
const ROTULOS_STATUS_JOB: Record<string, string> = {
  queued: "Na fila",
  running: "Em execução",
  succeeded: "Concluído",
  dead: "Falhou (tentativas esgotadas)",
  cancelled: "Cancelado",
};

export function rotuloStatusJob(status: string): string {
  return ROTULOS_STATUS_JOB[status] ?? status;
}

export function contagensPorStatus(valor: unknown): [string, number][] {
  const o = objeto(valor);
  if (!o) return [];
  return Object.entries(o)
    .flatMap(([status, n]) => {
      const numero = numeroOuNulo(n);
      return numero === null ? [] : [[status, numero] as [string, number]];
    })
    .sort(([a], [b]) => a.localeCompare(b));
}

export interface FonteOperacao {
  codigo: string;
  ultimaOk: string | null;
  ultimaFalha: string | null;
  falhas24h: number | null;
  acimaDoSugerido: boolean;
}

export function fontesOperacao(valor: unknown): FonteOperacao[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((item) => {
    const o = objeto(item);
    const codigo = texto(o?.codigo);
    if (!o || !codigo) return [];
    const falhas = numeroOuNulo(o.falhas_24h);
    return [
      {
        codigo,
        ultimaOk: texto(o.ultima_ok),
        ultimaFalha: texto(o.ultima_falha),
        falhas24h: falhas,
        acimaDoSugerido: falhas !== null && falhas > 2,
      },
    ];
  });
}

export function maioresTabelas(valor: unknown): { tabela: string; bytes: number }[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((item) => {
    const o = objeto(item);
    const tabela = texto(o?.tabela);
    const bytes = numeroOuNulo(o?.bytes);
    return tabela && bytes !== null ? [{ tabela, bytes }] : [];
  });
}

export function indicadoresOperacao(
  banco: Record<string, unknown>,
  processo: Record<string, unknown>,
  limites: Record<string, string> | undefined,
): IndicadorOperacao[] {
  const limite = (chave: string) => limites?.[chave] ?? null;
  const fila = numeroOuNulo(banco.fila_mais_antiga_segundos);
  const leases = numeroOuNulo(banco.leases_vencidos);
  const dead = numeroOuNulo(banco.dead_letters_7d);
  const p95 = numeroOuNulo(processo.p95_ms);
  const falhouAlertas = contagensPorStatus(banco.alertas).find(([s]) => s === "falhou")?.[1] ?? null;
  return [
    {
      chave: "fila_mais_antiga_segundos",
      rotulo: "Job mais antigo aguardando na fila (segundos)",
      valor: fila,
      limite: limite("fila_mais_antiga_segundos"),
      acimaDoSugerido: fila !== null && fila > 1800,
    },
    {
      chave: "leases_vencidos",
      rotulo: "Jobs em execução com lease vencido",
      valor: leases,
      limite: limite("leases_vencidos"),
      acimaDoSugerido: leases !== null && leases > 0,
    },
    {
      chave: "dead_letters_7d",
      rotulo: "Dead letters nos últimos 7 dias",
      valor: dead,
      limite: limite("dead_letters_7d"),
      acimaDoSugerido: dead !== null && dead > 0,
    },
    {
      chave: "alertas.falhou",
      rotulo: "Entregas de alerta com falha definitiva",
      valor: falhouAlertas,
      limite: limite("alertas.falhou"),
      acimaDoSugerido: falhouAlertas !== null && falhouAlertas > 0,
    },
    {
      chave: "p95_ms",
      rotulo: "Latência p95 da API neste processo (ms)",
      valor: p95,
      limite: limite("p95_ms"),
      acimaDoSugerido: p95 !== null && p95 > 1500,
    },
  ];
}
