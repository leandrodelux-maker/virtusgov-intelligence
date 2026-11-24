/**
 * Preferências de interface guardadas só no navegador (localStorage): tema e barra lateral.
 * Não contêm dado pessoal nem de organização. Este módulo é importável no servidor (layout raiz)
 * porque não usa APIs do navegador fora das funções.
 */
export const CHAVE_TEMA = "virtusgov:tema";
export const CHAVE_BARRA_LATERAL = "virtusgov:barra-lateral";
export const ATRIBUTO_BARRA_LATERAL = "data-barra-lateral";

/**
 * Executado de forma síncrona no <head>, antes da primeira pintura: aplica `.dark` em <html>
 * (escolha explícita ou, sem escolha, `prefers-color-scheme`) e o estado recolhido da barra
 * lateral. Evita o salto visual de tema/leiaute antes da hidratação.
 */
export const SCRIPT_PREFERENCIAS = `(function(){var d=document.documentElement,t=null,b=null;try{t=localStorage.getItem("${CHAVE_TEMA}");b=localStorage.getItem("${CHAVE_BARRA_LATERAL}")}catch(e){}var s=false;try{s=window.matchMedia("(prefers-color-scheme: dark)").matches}catch(e){}d.classList.toggle("dark",t==="escuro"||(t!=="claro"&&s));if(b==="recolhida")d.setAttribute("${ATRIBUTO_BARRA_LATERAL}","recolhida")})();`;
