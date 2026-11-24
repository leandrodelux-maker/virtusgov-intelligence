import { cookies } from "next/headers";
import { redirect } from "next/navigation";

/** Cookie HttpOnly de sessão definido pela API (o conteúdo nunca é lido aqui). */
const COOKIE_SESSAO = "__Host-virtus_session";

/**
 * Entrada da aplicação: com cookie de sessão vai ao painel (que valida a sessão na API e,
 * se inválida, devolve para /entrar); sem cookie, direto para /entrar.
 */
export default async function Inicio() {
  const temSessao = (await cookies()).has(COOKIE_SESSAO);
  redirect(temSessao ? "/painel" : "/entrar");
}
