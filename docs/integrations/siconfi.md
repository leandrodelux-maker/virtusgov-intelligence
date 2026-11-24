# Contrato de integração — SICONFI (Tesouro Nacional)
**Status:** **VALIDADA** em 24/11/2026: especificação oficial + chamadas reais (teste `externo` e sincronização no banco dev).

## Fonte
- Especificação: https://apidatalake.tesouro.gov.br/docs/siconfi (arquivo `/docs/siconfi.yaml`, Swagger 2).
- Host: `apidatalake.tesouro.gov.br/ords/cdwhprd/siconfi/tt/`. Sem autenticação.

## Endpoints usados
| Caminho | Parâmetros (documentados) |
|---|---|
| `GET /rreo` | `an_exercicio`, `nr_periodo` (1–6), `co_tipo_demonstrativo` (`RREO` ou `RREO Simplificado`) e `id_ente` (código IBGE), todos obrigatórios; `no_anexo` opcional |
| `GET /extrato_entregas` | `id_ente` e `an_referencia` |

Também documentados, mas ainda não usados: `/rgf`, `/dca`, `/entes`, `/msc_*`, `/anexos-relatorios`.

## Formato verificado (chamada real, Moiporá 5213400, 2024, 6º bimestre)
- Envelope ORDS: `{items, hasMore, limit (5000), offset, count, links}`; a paginação usa `offset`.
- Campos do RREO: `exercicio`, `demonstrativo`, `periodo`, `periodicidade`, `instituicao`, `cod_ibge` (número), `uf`, `populacao`, `anexo`, `esfera`, `rotulo`, `coluna`, `cod_conta`, `conta` e `valor` (número).
- **Há colunas percentuais** (`% (b/a)` e outras). A unidade de cada observação é registrada: `BRL` ou `percentual`.
- **`cod_conta` não é único.** O mesmo código se repete com descrições diferentes (ex.: Anexo 02, `RREO2TotalDespesas` por função e subfunção). A identidade da linha inclui `conta`.
- Resultado real: 1.238 linhas em 8 anexos; população 1.701 (informada para 2024).

## Regras
- O per capita usa a população informada pelo SICONFI **para o mesmo exercício**. Percentuais não têm per capita, e a falta de população gera motivo explícito.
- Linhas de outro ente ou exercício são rejeitadas.
- Republicação gera nova versão do registro bruto, e a observação corrente é atualizada.
