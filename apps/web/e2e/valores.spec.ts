import { expect, test } from "@playwright/test";

import { converterValorBrasileiro } from "../src/lib/valores";

/**
 * Lógica pura, sem navegador nem API: conversão do valor digitado no formato brasileiro para a
 * string decimal da API, por manipulação de texto (nunca float). Roda em um só projeto.
 */
test.describe("Conversão de valores digitados (sem navegador)", () => {
  test.skip(({ isMobile }) => isMobile, "Lógica pura: basta executar no projeto desktop.");

  const validos: [string, string][] = [
    ["1.500,00", "1500.00"],
    ["1500", "1500.00"],
    ["1500,5", "1500.50"],
    ["0,01", "0.01"],
    ["R$ 1.234.567,89", "1234567.89"],
    ["R$ 227.282,00", "227282.00"],
    ["  12,3 ", "12.30"],
    ["007", "7.00"],
    ["1.000.000", "1000000.00"],
    // 0,1 + 0,2 em float daria 0.30000000000000004; aqui não há aritmética
    ["0,30", "0.30"],
    ["9999999999999999,99", "9999999999999999.99"],
  ];

  for (const [entrada, esperado] of validos) {
    test(`“${entrada}” → "${esperado}"`, () => {
      expect(converterValorBrasileiro(entrada)).toEqual({ ok: true, valor: esperado });
    });
  }

  const invalidos: [string, RegExp][] = [
    ["", /Informe o valor/],
    ["-10,00", /positivo/],
    ["1500.50", /vírgula/],
    ["1,505", /2 casas/],
    ["1.50,00", /inválido/],
    ["1,2,3", /inválido/],
    ["abc", /inválido/],
    ["1e3", /inválido/],
    ["0,00", /maior que zero/],
    ["12345678901234567", /limite/],
  ];

  for (const [entrada, mensagem] of invalidos) {
    test(`“${entrada}” é recusado`, () => {
      const resultado = converterValorBrasileiro(entrada);
      expect(resultado.ok).toBe(false);
      if (!resultado.ok) expect(resultado.erro).toMatch(mensagem);
    });
  }

  test("zero é aceito quando permitido (valor autorizado no plano)", () => {
    expect(converterValorBrasileiro("0,00", { permitirZero: true })).toEqual({
      ok: true,
      valor: "0.00",
    });
  });
});
