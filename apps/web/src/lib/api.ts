import { createApiClient, type components } from "@virtusgov/contracts";

export type SessaoOut = components["schemas"]["SessaoOut"];
export type OrganizacaoResumo = components["schemas"]["OrganizacaoResumo"];
export type MfaConfiguracaoOut = components["schemas"]["MfaConfiguracaoOut"];
export type AceiteOut = components["schemas"]["AceiteOut"];

export const CABECALHO_CSRF = "X-CSRF-Token";
const METODOS_QUE_ALTERAM = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Cliente público: login, recuperação, redefinição, aceite de convite e leitura da sessão.
 * Mesma origem (/api/v1 é repassado pelo Next ao backend), com cookies HttpOnly.
 */
export const api = createApiClient();

export type ClienteApi = typeof api;

/**
 * Cliente para rotas autenticadas: injeta X-CSRF-Token em POST/PUT/PATCH/DELETE.
 * O token é lido a cada requisição de `obterCsrf` (memória — cache do TanStack Query),
 * nunca de localStorage/sessionStorage.
 */
export function criarClienteAutenticado(obterCsrf: () => string | null | undefined): ClienteApi {
  const cliente = createApiClient();
  cliente.use({
    onRequest({ request }) {
      if (!METODOS_QUE_ALTERAM.has(request.method)) return undefined;
      const csrf = obterCsrf();
      if (csrf) request.headers.set(CABECALHO_CSRF, csrf);
      return request;
    },
  });
  return cliente;
}

// ------------------------------------------------------------------ erros (RFC 9457)

export interface ErroDeCampo {
  campo: string;
  mensagem: string;
}

/** Problema normalizado a partir de application/problem+json (ou de falha de rede). */
export interface ProblemaApi {
  /** 0 quando não houve resposta (rede indisponível). */
  status: number;
  titulo: string;
  /** Mensagem exibível ao usuário, já em PT-BR. */
  detalhe: string;
  codigo?: string;
  erros: ErroDeCampo[];
  /** Segundos indicados em Retry-After (respostas 429). */
  aguardarSegundos?: number;
}

export class ErroApi extends Error {
  readonly problema: ProblemaApi;

  constructor(problema: ProblemaApi) {
    super(problema.detalhe);
    this.name = "ErroApi";
    this.problema = problema;
  }

  get status() {
    return this.problema.status;
  }

  get codigo() {
    return this.problema.codigo;
  }
}

const DETALHE_PADRAO: Record<number, string> = {
  0: "Não foi possível conectar ao servidor. Verifique a sua conexão e tente novamente.",
  401: "Sessão inválida ou expirada. Entre novamente.",
  403: "Você não tem permissão para esta ação.",
  404: "Recurso não encontrado.",
  422: "Verifique os campos destacados.",
  429: "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
};
const DETALHE_SERVIDOR =
  "O serviço está temporariamente indisponível. Tente novamente em instantes.";

function texto(valor: unknown): string | undefined {
  return typeof valor === "string" && valor.trim() ? valor : undefined;
}

function lerErrosDeCampo(valor: unknown): ErroDeCampo[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const { campo, mensagem } = item as Record<string, unknown>;
    const c = texto(campo);
    const m = texto(mensagem);
    return c && m ? [{ campo: c, mensagem: m.replace(/^Value error,\s*/i, "") }] : [];
  });
}

function lerRetryAfter(resposta?: Response): number | undefined {
  const valor = resposta?.headers.get("Retry-After");
  if (!valor) return undefined;
  const segundos = Number.parseInt(valor, 10);
  return Number.isFinite(segundos) && segundos > 0 ? segundos : undefined;
}

/** Extrai detail/codigo/errors de um corpo de erro da API (qualquer formato). */
export function extrairProblema(corpo: unknown, resposta?: Response): ProblemaApi {
  const status = resposta?.status ?? 0;
  const obj = typeof corpo === "object" && corpo !== null ? (corpo as Record<string, unknown>) : {};
  const erros = lerErrosDeCampo(obj.errors);
  const detalhe =
    texto(obj.detail) ??
    (status >= 500 ? DETALHE_SERVIDOR : DETALHE_PADRAO[status]) ??
    "Não foi possível concluir a operação.";
  return {
    status,
    titulo: texto(obj.title) ?? "Erro",
    detalhe,
    codigo: texto(obj.codigo),
    erros,
    aguardarSegundos: status === 429 ? lerRetryAfter(resposta) : undefined,
  };
}

/** Converte qualquer exceção em ProblemaApi (ex.: para exibir em um Alert). */
export function problemaDe(erro: unknown): ProblemaApi {
  if (erro instanceof ErroApi) return erro.problema;
  return extrairProblema(undefined);
}

/**
 * Mapeia erros de validação ("body.email") para o nome do campo ("email").
 * Mantém só a primeira mensagem de cada campo.
 */
export function errosPorCampo(problema: ProblemaApi): Record<string, string> {
  const mapa: Record<string, string> = {};
  for (const { campo, mensagem } of problema.erros) {
    const nome = campo.split(".").at(-1) ?? campo;
    mapa[nome] ??= mensagem;
  }
  return mapa;
}

export interface RespostaOpenApi<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/**
 * Executa uma chamada do openapi-fetch e devolve `data`; lança ErroApi em respostas não-2xx
 * e em falhas de rede, para uso direto em queryFn/mutationFn do TanStack Query.
 */
export async function executar<T>(chamada: Promise<RespostaOpenApi<T>>): Promise<T> {
  let resultado: RespostaOpenApi<T>;
  try {
    resultado = await chamada;
  } catch {
    throw new ErroApi(extrairProblema(undefined));
  }
  if (!resultado.response.ok) {
    throw new ErroApi(extrairProblema(resultado.error, resultado.response));
  }
  return resultado.data as T;
}

/** "cerca de 15 minutos" a partir de segundos de Retry-After. */
export function descreverEspera(segundos: number): string {
  if (segundos < 60) return `${segundos} segundo${segundos === 1 ? "" : "s"}`;
  const minutos = Math.ceil(segundos / 60);
  return `cerca de ${minutos} minuto${minutos === 1 ? "" : "s"}`;
}
