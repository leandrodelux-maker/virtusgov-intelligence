# Fixtures CGU — caso piloto Moiporá (proveniência: "resposta fornecida pelo usuário")
**Não são respostas reais da API.** São reconstruções no formato dos DTOs do OpenAPI oficial
(`docs/integrations/cgu.md`) usando **somente** os dados informados pelo gestor (FONTES.md / missão):
documento `257001000012025OB070620`, pagamento em 04/12/2025, R$ 227.282,00, emenda 71100002,
autor Bancada de Goiás, ação 2E89, processo 25000209909202519, favorecido Fundo Municipal de Saúde
de Moiporá (CNPJ 11804208000180).

Hipóteses explícitas (a confirmar na 1ª resposta real com chave nova — P2/P15):
- `codigoEmenda` = `71100002` (o formato real do código pode incluir o ano);
- valores e datas em formato brasileiro (`227.282,00`, `04/12/2025`) e fase textual (`Pagamento`);
- totais nacionais da emenda (`valorPago` etc.) **desconhecidos → nulos** (ausência ≠ zero);
- demais campos não informados → ausentes/nulos. A proposta 36000706769202500 não tem campo
  identificado no contrato e não aparece aqui.
