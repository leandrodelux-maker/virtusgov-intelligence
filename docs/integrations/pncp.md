# Contrato de integração — PNCP (Portal Nacional de Contratações Públicas)
**Status:** **VALIDADA** em 24/11/2026: OpenAPI oficial + chamadas reais (teste `externo` e sincronização no banco dev).

## Fontes oficiais
- API de consulta: OpenAPI `https://pncp.gov.br/api/consulta/v3/api-docs` (versão "1.0"), arquivada em [evidencias/pncp-consulta-openapi-v3-2026-11-24.json](../evidencias/pncp-consulta-openapi-v3-2026-11-24.json) (SHA-256 do original começando por `aa6c715a`).
- API principal (itens e tabelas de domínio): OpenAPI `https://pncp.gov.br/api/pncp/v3/api-docs`.
- Autenticação: nenhuma, para consulta. Host permitido: `pncp.gov.br`. Base no catálogo: `https://pncp.gov.br/api`.

## Endpoints usados
| Uso | Caminho | Parâmetros |
|---|---|---|
| Modalidades (tabela de domínio) | `GET /pncp/v1/modalidades` | — (20 modalidades em 24/11/2026; os códigos **nunca** ficam fixos no código) |
| Contratações publicadas | `GET /consulta/v1/contratacoes/publicacao` | obrigatórios: `dataInicial` e `dataFinal` (formato `yyyyMMdd`), `codigoModalidadeContratacao` e `pagina`; opcionais: `codigoMunicipioIbge`, `uf`, `cnpj`, `tamanhoPagina` (10–50) |
| Itens da contratação | `GET /pncp/v1/orgaos/{cnpj}/compras/{ano}/{sequencial}/itens` | `pagina` e `tamanhoPagina` (opcionais) |

## Formato verificado por chamada real
- **Contratações:** envelope `{data, totalRegistros, totalPaginas, numeroPagina, paginasRestantes, empty}`.
  - Os itens trazem `numeroControlePNCP`, `anoCompra`, `sequencialCompra`, `orgaoEntidade {cnpj, razaoSocial, …}`, `unidadeOrgao {codigoIbge, municipioNome, ufSigla, codigoUnidade, …}`, `modalidadeId`/`modalidadeNome`, `situacaoCompraNome`, `objetoCompra`, `valorTotalEstimado` e `valorTotalHomologado` (**números JSON**), `dataPublicacaoPncp`, `emendaParlamentar` e outros.
  - **HTTP 204 sem corpo = nenhum resultado no recorte** (observado em Moiporá/2025).
- **Itens** (`RecuperarCompraItemSigiloDTO`): `numeroItem`, `descricao`, `unidadeMedida`, `quantidade`, `valorUnitarioEstimado`, `valorTotal` (números) e `orcamentoSigiloso`, entre outros.

## Regras do conector
- Números lidos como `Decimal`.
- Preço unitário e quantidade com 4 casas; totais com 2.
- Item com orçamento sigiloso fica **sem valor**.
- A unidade é normalizada por uma tabela explícita e conservadora, e a unidade original é preservada.
- O conector sincroniza por recorte (município + período de até 31 dias + modalidades ativas da tabela de domínio).
- Registros brutos são versionados por hash.

## Banco de preços
Pesquisa em `/api/v1/precos/pesquisa` e exportação CSV reproduzível. A metodologia e as ressalvas estão em `apps/api/src/virtusgov/precos.py` e `api/routes/compras.py`. O resultado é **subsídio**, não pesquisa de preços definitiva.
