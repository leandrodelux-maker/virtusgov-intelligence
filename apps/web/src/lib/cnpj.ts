/**
 * Validação de CNPJ no cliente com a MESMA regra do backend
 * (apps/api/src/virtusgov/documentos.py › normalizar_cnpj): remove ".", "-", "/" e espaços;
 * exige 14 dígitos, recusa sequências de um só dígito (ex.: 00000000000000) e confere os dois
 * dígitos verificadores (módulo 11). A validação aqui só evita uma requisição inútil: a regra
 * final é do servidor (422 `cnpj_invalido`). Pendência P18: o CNPJ alfanumérico ainda não é
 * aceito — nem aqui, nem na API.
 *
 * Sem importações: o módulo é testado diretamente pelo Playwright (e2e/fornecedores.spec.ts).
 */
const PESOS_1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const PESOS_2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;

function digitoVerificador(digitos: string, pesos: readonly number[]): number {
  let soma = 0;
  pesos.forEach((peso, indice) => {
    soma += Number(digitos.charAt(indice)) * peso;
  });
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export type ResultadoCnpj = { ok: true; cnpj: string } | { ok: false; erro: string };

export function validarCnpj(valor: string): ResultadoCnpj {
  const digitos = valor.replace(/[.\-/\s]/g, "");
  if (!digitos) return { ok: false, erro: "Informe o CNPJ." };
  if (!/^[0-9]{14}$/.test(digitos)) {
    return { ok: false, erro: "O CNPJ deve ter 14 dígitos (pontos, barra e hífen são opcionais)." };
  }
  if (new Set(digitos).size === 1) return { ok: false, erro: "CNPJ inválido." };
  if (
    digitoVerificador(digitos, PESOS_1) !== Number(digitos.charAt(12)) ||
    digitoVerificador(digitos, PESOS_2) !== Number(digitos.charAt(13))
  ) {
    return { ok: false, erro: "CNPJ inválido: os dígitos verificadores não conferem." };
  }
  return { ok: true, cnpj: digitos };
}
