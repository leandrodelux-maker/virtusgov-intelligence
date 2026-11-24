import type { SessaoOut } from "./api";

/** Rotas do fluxo de autenticação. */
export const ROTAS = {
  entrar: "/entrar",
  recuperarSenha: "/recuperar-senha",
  verificacao: "/verificacao",
  configurarMfa: "/seguranca/mfa",
  selecionarOrganizacao: "/selecionar-organizacao",
  convite: "/convite",
  painel: "/painel",
} as const;

/**
 * Para onde levar a pessoa depois de autenticar (ou de concluir uma etapa do fluxo).
 * Função pura: quem chama informa se há convite pendente nesta aba.
 */
export function destinoAposAutenticacao(sessao: SessaoOut, convitePendente = false): string {
  if (sessao.mfa_pendente) return ROTAS.verificacao;
  if (sessao.mfa_obrigatorio) return ROTAS.configurarMfa;
  if (convitePendente) return ROTAS.convite;
  if (!sessao.organizacao_ativa && sessao.organizacoes.length > 1) {
    return ROTAS.selecionarOrganizacao;
  }
  return ROTAS.painel;
}

// ------------------------------------------------------------------ regras de acesso por página

type Regra = (sessao: SessaoOut | null, convitePendente: boolean) => string | null;

/** /verificacao: só com sessão aguardando o segundo fator. */
export const regraVerificacao: Regra = (s, convite) =>
  !s ? ROTAS.entrar : s.mfa_pendente ? null : destinoAposAutenticacao(s, convite);

/** /seguranca/mfa e /selecionar-organizacao: sessão com o segundo fator já verificado. */
export const regraSessaoVerificada: Regra = (s) =>
  !s ? ROTAS.entrar : s.mfa_pendente ? ROTAS.verificacao : null;

/** /painel: sessão completa (MFA concluído/configurado e organização definida, se houver mais de uma). */
export const regraPainel: Regra = (s) => {
  if (!s) return ROTAS.entrar;
  const destino = destinoAposAutenticacao(s);
  return destino === ROTAS.painel ? null : destino;
};

const PAPEIS: Record<string, string> = {
  admin_org: "Administrador(a)",
  gestor: "Gestor(a)",
  analista: "Analista",
  controle_interno: "Controle interno",
  leitor: "Leitor(a)",
};

/** Tipos de organização conforme o enum do contrato (OrganizacaoIn.tipo). */
const TIPOS_ORGANIZACAO: Record<string, string> = {
  prefeitura: "Prefeitura",
  fundo: "Fundo",
  secretaria: "Secretaria",
  camara: "Câmara",
  consorcio: "Consórcio",
  outro: "Outro",
};

export function rotuloPapel(papel: string | null | undefined): string {
  if (!papel) return "Sem papel definido";
  return PAPEIS[papel] ?? papel;
}

export function rotuloTipoOrganizacao(tipo: string): string {
  return TIPOS_ORGANIZACAO[tipo] ?? tipo;
}

// ------------------------------------------------------------------ validação no cliente
// Espelha apenas limites estruturais do contrato; a política real é validada no servidor.

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const SENHA_MIN = 12;
export const SENHA_MAX = 128;

export function validarEmail(valor: string): string | undefined {
  const email = valor.trim();
  if (!email) return "Informe o seu e-mail.";
  if (email.length > 254 || !EMAIL_RE.test(email)) return "Informe um e-mail válido.";
  return undefined;
}

/** Comprimento em caracteres (code points), como o servidor conta. */
function comprimento(valor: string): number {
  return Array.from(valor).length;
}

export function validarNovaSenha(valor: string): string | undefined {
  if (!valor) return "Informe a nova senha.";
  const n = comprimento(valor);
  if (n < SENHA_MIN) return `A senha deve ter ao menos ${SENHA_MIN} caracteres.`;
  if (n > SENHA_MAX) return `A senha deve ter no máximo ${SENHA_MAX} caracteres.`;
  return undefined;
}

export function validarConfirmacao(senha: string, confirmacao: string): string | undefined {
  if (!confirmacao) return "Repita a senha para confirmar.";
  if (senha !== confirmacao) return "As senhas não coincidem.";
  return undefined;
}

export function validarCodigo(valor: string): string | undefined {
  if (!valor) return "Informe o código de 6 dígitos.";
  if (!/^[0-9]{6}$/.test(valor)) return "O código deve ter exatamente 6 dígitos.";
  return undefined;
}

/** Mantém só dígitos, no máximo 6 (colar "123 456" funciona). */
export function normalizarCodigo(valor: string): string {
  return valor.replace(/\D/g, "").slice(0, 6);
}

/** Primeiro campo com erro, na ordem do formulário — para mover o foco. */
export function primeiroComErro<T extends string>(
  ordem: readonly T[],
  erros: Partial<Record<T, string>>,
): T | undefined {
  return ordem.find((campo) => erros[campo]);
}
