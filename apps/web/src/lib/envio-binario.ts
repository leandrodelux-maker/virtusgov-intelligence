import { CABECALHO_CSRF, ErroApi, extrairProblema } from "./api";

/**
 * Envio de arquivo como CORPO BINÁRIO (sem multipart; application/octet-stream por padrão ou o
 * tipo declarado no contrato, ex.: text/csv nas importações), por
 * XMLHttpRequest para expor o progresso do envio — o fetch não informa progresso de upload.
 * Mesma origem, com cookies HttpOnly; o token CSRF vai no cabeçalho X-CSRF-Token.
 * Respostas não-2xx viram ErroApi (RFC 9457), como em `executar`.
 */
export interface OpcoesEnvio {
  csrf: string | undefined;
  /** Fração enviada (0–1); chamado durante o envio do corpo. */
  aoProgresso?: (fracao: number) => void;
  sinal?: AbortSignal;
  /** Content-Type do corpo (padrão application/octet-stream). */
  tipoConteudo?: string;
  /** Método HTTP do contrato (padrão POST; a logo da organização usa PUT). */
  metodo?: "POST" | "PUT";
}

function lerJson(texto: string): unknown {
  if (!texto) return undefined;
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}

export function enviarBinario<T>(url: string, corpo: Blob, opcoes: OpcoesEnvio): Promise<T> {
  return new Promise<T>((resolver, rejeitar) => {
    const xhr = new XMLHttpRequest();
    xhr.open(opcoes.metodo ?? "POST", url);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", opcoes.tipoConteudo ?? "application/octet-stream");
    xhr.setRequestHeader("Accept", "application/json");
    if (opcoes.csrf) xhr.setRequestHeader(CABECALHO_CSRF, opcoes.csrf);

    xhr.upload.onprogress = (evento) => {
      if (evento.lengthComputable && evento.total > 0) {
        opcoes.aoProgresso?.(Math.min(1, evento.loaded / evento.total));
      }
    };
    const falhaDeRede = () => rejeitar(new ErroApi(extrairProblema(undefined)));
    xhr.onerror = falhaDeRede;
    xhr.onabort = falhaDeRede;
    xhr.ontimeout = falhaDeRede;
    xhr.onload = () => {
      const corpoResposta = lerJson(xhr.responseText);
      if (xhr.status >= 200 && xhr.status < 300) {
        resolver(corpoResposta as T);
        return;
      }
      const cabecalhos = new Headers();
      const retryAfter = xhr.getResponseHeader("Retry-After");
      if (retryAfter) cabecalhos.set("Retry-After", retryAfter);
      // Response só para reaproveitar extrairProblema (status e Retry-After)
      const status = xhr.status >= 200 && xhr.status <= 599 ? xhr.status : 500;
      rejeitar(
        new ErroApi(extrairProblema(corpoResposta, new Response(null, { status, headers: cabecalhos }))),
      );
    };

    if (opcoes.sinal) {
      if (opcoes.sinal.aborted) {
        falhaDeRede();
        return;
      }
      opcoes.sinal.addEventListener("abort", () => xhr.abort(), { once: true });
    }
    xhr.send(corpo);
  });
}
