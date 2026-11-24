# Goiás e saúde — SISLOG, Dados Abertos Goiás, FNS, InvestSUS
**Status:** nenhuma API verificada. As fontes ficam `nao_verificado` e **desativadas** no catálogo. A entrada de dados é por **importação autorizada** de arquivos oficiais exportados pela organização.

## Verificações realizadas (24/11/2026)
- `https://dadosabertos.go.gov.br/api/3/action/package_search` (caminho padrão de API CKAN) retornou **HTML** em vez de JSON. Nenhuma API foi confirmada; não presumir.
- SISLOG, FNS (consulta pública) e InvestSUS: sem API documentada encontrada. Nenhuma automação de login, CAPTCHA ou área restrita.

## Importação (staging)
1. `POST /api/v1/importacoes?modelo=…&fonte=…&nome=…` com o CSV no corpo. Aceita UTF-8 ou Windows-1252; detecta `;`, `,`, tab ou `|`; o mesmo arquivo não é aceito duas vezes por modelo (verificado por SHA-256).
2. `PUT /api/v1/importacoes/{id}/mapeamento`: **o usuário mapeia campo de destino → coluna do arquivo**, e o layout nunca é presumido. A validação é por tipo:
   - CNPJ com dígito verificador;
   - código IBGE de 7 dígitos;
   - valor em formato brasileiro, por parser estrito;
   - data DD/MM/AAAA ou ISO;
   - ano.
3. Relatório com erros por linha e campo, além de duplicidades dentro do lote e frente a lotes já aprovados.
4. `POST /api/v1/importacoes/{id}/revisao`: **aprovação humana** pelo administrador da organização, que só é possível sem erros. Tudo é auditado.

Modelos disponíveis: `emendas_estaduais` (SISLOG / Dados Abertos Goiás), `repasses_fns` (FNS) e `planos_investsus` (InvestSUS).
