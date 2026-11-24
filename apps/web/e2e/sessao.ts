import path from "node:path";

/** Sessão do usuário E2E (cookie HttpOnly real) — gerada pelo login, ignorada pelo Git. */
export const ARQUIVO_SESSAO = path.join(__dirname, ".auth", "sessao.json");
