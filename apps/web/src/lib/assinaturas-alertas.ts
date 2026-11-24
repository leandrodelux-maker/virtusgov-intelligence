import { validarCnpj } from "./cnpj";
import { dataIsoValida, hojeEmBrasilia } from "./formatacao";

/**
 * Alertas: preferências (opt-in), rótulos e validação no cliente, espelhando o contrato
 * (AssinaturaIn/AssinaturaPatch) e as regras de apps/api/src/virtusgov/api/routes/alertas.py.
 * O servidor continua sendo a regra final (422, 409).
 *
 * Só importa módulos puros: testado diretamente pelo Playwright (e2e/alertas.spec.ts).
 */
export const TIPOS_EVENTO = [
  "emenda.documento",
  "sancao.registro",
  "convenio.registro",
  "convenio.vigencia",
  "pncp.contratacao",
] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];

export function tipoEventoValido(valor: string): valor is TipoEvento {
  return (TIPOS_EVENTO as readonly string[]).includes(valor);
}

export type Frequencia = "imediata" | "diaria" | "semanal";
export type Canal = "email" | "whatsapp";
/** Escopo da assinatura: a API usa o sujeito se houver; senão o município; senão a cobertura. */
export type Escopo = "cobertura" | "municipio" | "sujeito";

export const FREQUENCIAS: readonly { valor: Frequencia; rotulo: string; descricao: string }[] = [
  {
    valor: "imediata",
    rotulo: "Imediata",
    descricao: "Uma mensagem por evento detectado, assim que o envio for processado.",
  },
  {
    valor: "diaria",
    rotulo: "Resumo diário",
    descricao: "Um resumo por dia, a partir da hora escolhida no fuso informado.",
  },
  {
    valor: "semanal",
    rotulo: "Resumo semanal",
    descricao: "Um resumo por semana, no dia e na hora escolhidos.",
  },
];

/** Dia da semana ISO (1 = segunda-feira … 7 = domingo), como `extract(isodow)` na API. */
export const DIAS_SEMANA: readonly { valor: number; rotulo: string }[] = [
  { valor: 1, rotulo: "Segunda-feira" },
  { valor: 2, rotulo: "Terça-feira" },
  { valor: 3, rotulo: "Quarta-feira" },
  { valor: 4, rotulo: "Quinta-feira" },
  { valor: 5, rotulo: "Sexta-feira" },
  { valor: 6, rotulo: "Sábado" },
  { valor: 7, rotulo: "Domingo" },
];

export const FUSO_PADRAO = "America/Sao_Paulo";

/** Fusos IANA do território brasileiro (a API aceita qualquer fuso "Região/Cidade" válido). */
export const FUSOS_BRASIL: readonly { valor: string; rotulo: string }[] = [
  { valor: "America/Sao_Paulo", rotulo: "Horário de Brasília (America/Sao_Paulo)" },
  { valor: "America/Bahia", rotulo: "Bahia (America/Bahia)" },
  { valor: "America/Fortaleza", rotulo: "Nordeste — MA, PI, CE, RN, PB (America/Fortaleza)" },
  { valor: "America/Recife", rotulo: "Pernambuco (America/Recife)" },
  { valor: "America/Maceio", rotulo: "Alagoas e Sergipe (America/Maceio)" },
  { valor: "America/Belem", rotulo: "Pará (leste) e Amapá (America/Belem)" },
  { valor: "America/Santarem", rotulo: "Pará (oeste) (America/Santarem)" },
  { valor: "America/Araguaina", rotulo: "Tocantins (America/Araguaina)" },
  { valor: "America/Cuiaba", rotulo: "Mato Grosso (America/Cuiaba)" },
  { valor: "America/Campo_Grande", rotulo: "Mato Grosso do Sul (America/Campo_Grande)" },
  { valor: "America/Manaus", rotulo: "Amazonas (leste) (America/Manaus)" },
  { valor: "America/Porto_Velho", rotulo: "Rondônia (America/Porto_Velho)" },
  { valor: "America/Boa_Vista", rotulo: "Roraima (America/Boa_Vista)" },
  { valor: "America/Rio_Branco", rotulo: "Acre (America/Rio_Branco)" },
  { valor: "America/Eirunepe", rotulo: "Amazonas (oeste) (America/Eirunepe)" },
  { valor: "America/Noronha", rotulo: "Fernando de Noronha (America/Noronha)" },
];

const FUSO_FORMATO = /^[A-Za-z]+(\/[A-Za-z_+-]+){1,2}$/;

export function rotuloFuso(fuso: string): string {
  return FUSOS_BRASIL.find((f) => f.valor === fuso)?.rotulo ?? fuso;
}

export function rotuloFrequencia(frequencia: string): string {
  return FREQUENCIAS.find((f) => f.valor === frequencia)?.rotulo ?? frequencia;
}

export function rotuloDiaSemana(dia: number): string {
  return DIAS_SEMANA.find((d) => d.valor === dia)?.rotulo ?? String(dia);
}

const hora = (h: number) => `${String(h).padStart(2, "0")}h`;

/** "Resumo semanal — segunda-feira às 08h (Horário de Brasília …)". */
export function descreverAgenda(a: {
  frequencia: string;
  hora_envio: number;
  dia_semana: number;
  fuso: string;
}): string {
  if (a.frequencia === "imediata") return "Imediata (a cada evento)";
  const quando =
    a.frequencia === "semanal"
      ? `${rotuloDiaSemana(a.dia_semana).toLowerCase()} às ${hora(a.hora_envio)}`
      : `todos os dias às ${hora(a.hora_envio)}`;
  return `${rotuloFrequencia(a.frequencia)} — ${quando}, ${rotuloFuso(a.fuso)}`;
}

/** Só os 4 últimos dígitos, como a API devolve (`telefone_final`). */
export function mascararTelefone(final: string | null): string {
  return final ? `•••• ${final}` : "Não informado";
}

// ------------------------------------------------------------------ entregas e eventos

const STATUS_ENTREGA: Record<string, { rotulo: string; variante: "sucesso" | "aviso" | "erro" | "neutro" | "info" }> = {
  pendente: { rotulo: "Pendente", variante: "neutro" },
  enviando: { rotulo: "Enviando", variante: "info" },
  enviado: { rotulo: "Enviado", variante: "sucesso" },
  falha_temporaria: { rotulo: "Falha temporária", variante: "aviso" },
  falhou: { rotulo: "Falhou", variante: "erro" },
  cancelado: { rotulo: "Cancelado", variante: "neutro" },
};

export function descreverStatusEntrega(status: string) {
  return STATUS_ENTREGA[status] ?? { rotulo: status, variante: "neutro" as const };
}

const MOTIVOS_CANCELAMENTO: Record<string, string> = {
  sem_acesso: "Sem acesso à organização (vínculo ou permissão removidos)",
  descadastrado: "Descadastrado pelo link do e-mail",
  assinatura_inativa: "Assinatura pausada",
  canal_desativado: "Canal desativado nesta instalação",
};

export function rotuloMotivoCancelamento(motivo: string | null): string | null {
  if (!motivo) return null;
  return MOTIVOS_CANCELAMENTO[motivo] ?? motivo;
}

export function rotuloTipoEntrega(tipo: string): string {
  return tipo === "imediata" ? "Imediata" : tipo === "resumo" ? "Resumo" : tipo;
}

export function rotuloCanal(canal: string): string {
  return canal === "email" ? "E-mail" : canal === "whatsapp" ? "WhatsApp" : canal;
}

const MUDANCAS: Record<string, string> = { novo: "Novo", alterado: "Alterado", prazo: "Prazo" };

export function rotuloMudanca(mudanca: string): string {
  return MUDANCAS[mudanca] ?? mudanca;
}

/** Rótulos dos campos conhecidos de `detalhes` (objeto livre vindo da fonte, só exibido). */
export const ROTULOS_DETALHES: Record<string, string> = {
  emenda: "Emenda",
  ano: "Ano",
  fase: "Fase",
  documento: "Documento",
  data: "Data",
  valor: "Valor",
  favorecido: "Favorecido",
  favorecido_cnpj: "CNPJ do favorecido",
  cadastro: "Cadastro",
  tipo: "Tipo",
  orgao: "Órgão",
  inicio: "Início",
  fim: "Fim",
  publicacao: "Publicação",
  fundamentacao: "Fundamentação",
  processo: "Processo",
  objeto: "Objeto",
  situacao: "Situação",
  concedente: "Concedente",
  valor_total: "Valor total",
  valor_liberado: "Valor liberado",
  vigencia_inicio: "Início da vigência",
  vigencia_fim: "Fim da vigência",
  datas_inconsistentes: "Datas incoerentes na fonte",
  dias_restantes: "Dias restantes",
  limiar_dias: "Limiar (dias)",
  numero_controle: "Número de controle PNCP",
  modalidade: "Modalidade",
  valor_estimado: "Valor estimado",
  publicado_em: "Publicado em",
};

export const CAMPOS_MONETARIOS_DETALHES = new Set([
  "valor",
  "valor_total",
  "valor_liberado",
  "valor_estimado",
]);

// ------------------------------------------------------------------ formulário

export interface BrutosAssinatura {
  nome: string;
  tipos: string[];
  escopo: Escopo;
  municipio_ibge: string;
  sujeito: string;
  canal: Canal;
  telefone: string;
  consentimento: boolean;
  frequencia: Frequencia | "";
  hora_envio: string;
  dia_semana: string;
  fuso: string;
}

/** Corpo de POST /api/v1/alertas/assinaturas (AssinaturaIn). */
export interface NovaAssinaturaAlerta {
  nome: string;
  tipos: TipoEvento[];
  municipio_ibge: string | null;
  sujeito: string | null;
  canal: Canal;
  telefone: string | null;
  consentimento_whatsapp: boolean;
  frequencia: Frequencia;
  hora_envio: number;
  dia_semana: number;
  fuso: string;
}

export type CampoAssinatura =
  | "nome"
  | "tipos"
  | "municipio_ibge"
  | "sujeito"
  | "telefone"
  | "consentimento"
  | "frequencia"
  | "hora_envio"
  | "dia_semana"
  | "fuso";

export const ORDEM_CAMPOS_ASSINATURA: readonly CampoAssinatura[] = [
  "nome",
  "tipos",
  "municipio_ibge",
  "sujeito",
  "telefone",
  "consentimento",
  "frequencia",
  "hora_envio",
  "dia_semana",
  "fuso",
];

export type ErrosAssinatura = Partial<Record<CampoAssinatura, string>>;

/** Máscara de CNPJ numérico ou alfanumérico (11.804.208/0001-80, 12.ABC.345/01DE-35). */
const CNPJ_FORMATADO = /^[0-9A-Z]{2}\.[0-9A-Z]{3}\.[0-9A-Z]{3}\/[0-9A-Z]{4}-\d{2}$/;

/**
 * Normaliza o sujeito: CNPJ com máscara (numérico ou alfanumérico) vira 14 caracteres sem
 * pontuação, em maiúsculas (é assim que as sanções o registram), e tem o DV conferido; 14
 * dígitos também são tratados como CNPJ. Os demais códigos (emenda, convênio, controle PNCP)
 * seguem em maiúsculas, como digitados — um CNPJ alfanumérico sem máscara já está nesse formato.
 */
export function normalizarSujeito(valor: string): { sujeito?: string; erro?: string } {
  const texto = valor.trim().toUpperCase();
  if (!texto) return { erro: "Informe o código do sujeito." };
  if (CNPJ_FORMATADO.test(texto) || /^\d{14}$/.test(texto)) {
    const cnpj = validarCnpj(texto);
    return cnpj.ok ? { sujeito: cnpj.cnpj } : { erro: cnpj.erro };
  }
  if (!/^[0-9A-Z./-]{4,40}$/.test(texto)) {
    return { erro: "Use de 4 a 40 caracteres: letras, números, ponto, barra ou hífen." };
  }
  return { sujeito: texto };
}

export function validarHora(valor: string): number | null {
  if (!/^\d{1,2}$/.test(valor.trim())) return null;
  const numero = Number.parseInt(valor, 10);
  return numero >= 0 && numero <= 23 ? numero : null;
}

export function validarAssinatura(brutos: BrutosAssinatura): {
  dados?: NovaAssinaturaAlerta;
  erros: ErrosAssinatura;
} {
  const erros: ErrosAssinatura = {};
  const nome = brutos.nome.trim().replace(/\s+/g, " ");
  if (nome.length < 3) erros.nome = "Informe um nome com ao menos 3 caracteres.";
  else if (nome.length > 120) erros.nome = "Use no máximo 120 caracteres.";

  const tipos = [...new Set(brutos.tipos)].filter(tipoEventoValido);
  if (tipos.length === 0) erros.tipos = "Escolha ao menos um tipo de evento.";

  let municipio: string | null = null;
  let sujeito: string | null = null;
  if (brutos.escopo === "municipio") {
    const codigo = brutos.municipio_ibge.trim();
    if (!/^\d{7}$/.test(codigo)) erros.municipio_ibge = "O código IBGE tem 7 dígitos.";
    else municipio = codigo;
  } else if (brutos.escopo === "sujeito") {
    const resultado = normalizarSujeito(brutos.sujeito);
    if (resultado.erro) erros.sujeito = resultado.erro;
    else sujeito = resultado.sujeito ?? null;
  }

  let telefone: string | null = null;
  if (brutos.canal === "whatsapp") {
    const digitos = brutos.telefone.replace(/\D/g, "");
    if (!/^\d{12,13}$/.test(digitos)) {
      erros.telefone = "Informe o número com código do país e DDD: 12 ou 13 dígitos, ex.: 55 + DDD + número.";
    } else telefone = digitos;
    if (!brutos.consentimento) {
      erros.consentimento = "O envio por WhatsApp exige o seu consentimento explícito.";
    }
  }

  if (!brutos.frequencia) erros.frequencia = "Escolha a frequência.";

  const horaEnvio = validarHora(brutos.hora_envio);
  if (brutos.frequencia !== "imediata" && horaEnvio === null) {
    erros.hora_envio = "Escolha uma hora entre 0 e 23.";
  }
  const dia = Number.parseInt(brutos.dia_semana, 10);
  if (brutos.frequencia === "semanal" && !(dia >= 1 && dia <= 7)) {
    erros.dia_semana = "Escolha o dia da semana.";
  }
  const fuso = brutos.fuso.trim();
  if (!FUSO_FORMATO.test(fuso)) erros.fuso = "Escolha um fuso horário (formato Região/Cidade).";

  if (Object.keys(erros).length > 0 || !brutos.frequencia) return { erros };
  return {
    erros,
    dados: {
      nome,
      tipos,
      municipio_ibge: municipio,
      sujeito,
      canal: brutos.canal,
      telefone,
      consentimento_whatsapp: brutos.canal === "whatsapp" && brutos.consentimento,
      frequencia: brutos.frequencia,
      hora_envio: horaEnvio ?? 8,
      dia_semana: dia >= 1 && dia <= 7 ? dia : 1,
      fuso,
    },
  };
}

// ------------------------------------------------------------------ período do relatório

export const PERIODO_MAXIMO_DIAS = 366;

const DIA_MS = 24 * 60 * 60 * 1000;

function diasEntre(inicio: string, fim: string): number {
  return Math.round((Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / DIA_MS);
}

/** Período padrão: do primeiro dia do mês corrente até hoje (horário de Brasília). */
export function periodoPadrao(agora: Date = new Date()): { inicio: string; fim: string } {
  const hoje = hojeEmBrasilia(agora);
  return { inicio: `${hoje.slice(0, 8)}01`, fim: hoje };
}

export function validarPeriodo(
  inicio: string,
  fim: string,
): { periodo?: { inicio: string; fim: string }; erros: { inicio?: string; fim?: string } } {
  const erros: { inicio?: string; fim?: string } = {};
  if (!dataIsoValida(inicio.trim())) erros.inicio = "Informe a data inicial.";
  if (!dataIsoValida(fim.trim())) erros.fim = "Informe a data final.";
  if (!erros.inicio && !erros.fim) {
    const dias = diasEntre(inicio.trim(), fim.trim());
    if (dias < 0) erros.fim = "A data final deve ser igual ou posterior à inicial.";
    else if (dias > PERIODO_MAXIMO_DIAS) erros.fim = `O período máximo é de ${PERIODO_MAXIMO_DIAS} dias.`;
  }
  if (erros.inicio || erros.fim) return { erros };
  return { erros, periodo: { inicio: inicio.trim(), fim: fim.trim() } };
}
