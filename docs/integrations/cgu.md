# Contrato de integração — CGU, API do Portal da Transparência
**Status:** contrato **documental** validado em 24/11/2026 pelo OpenAPI oficial. **Sem chamada real autenticada** até existir uma chave nova (P2). Não usar a chave compartilhada anteriormente.

## Fonte
- OpenAPI oficial: `https://api.portaldatransparencia.gov.br/v3/api-docs` (OpenAPI 3.0.1, versão da API "1.0", 109 caminhos). Cópia arquivada em [evidencias/cgu-openapi-v3-2026-11-24.json](../evidencias/cgu-openapi-v3-2026-11-24.json), com SHA-256 do original começando por `d3e0272100b06392`.
- Interface: https://api.portaldatransparencia.gov.br/swagger-ui/index.html
- Servidor: `https://api.portaldatransparencia.gov.br`
- Autenticação: cabeçalho **`chave-api-dados`** (apiKey). Cadastro em http://www.portaldatransparencia.gov.br/api-de-dados/cadastrar-email
- Licença declarada: Decreto nº 8.777, de 11 de maio de 2016.

## Endpoints usados no MVP (etapa 04)
| Método e caminho | Parâmetros (documentados) | Resposta 200 |
|---|---|---|
| `GET /api-de-dados/emendas` | `pagina` (**obrigatório**), `codigoEmenda`, `numeroEmenda`, `nomeAutor`, `tipoEmenda`, `ano` (int), `codigoFuncao`, `codigoSubfuncao` | array de `ConsultaEmendasDTO` |
| `GET /api-de-dados/emendas/documentos/{codigo}` | `codigo` (path), `pagina` (**obrigatório**) | array de `DocumentoRelacionadoEmendaDTO` |
| `GET /api-de-dados/despesas/documentos/{codigo}` | `codigo` (path) = Unidade Gestora + Gestão + Número do documento | objeto `DespesasPorDocumentoDTO` |
| `GET /api-de-dados/despesas/documentos-relacionados` | `codigoDocumento` (**obrigatório**), `fase` (int, **obrigatório**) | — |
| `GET /api-de-dados/despesas/recursos-recebidos` | `mesAnoInicio`, `mesAnoFim`, `pagina` (**obrigatórios**), `codigoFavorecido`, `codigoIBGE`, `uf` e outros | — |

Respostas de erro documentadas: 400, 401 e 500.

## Esquemas (campos conforme o OpenAPI)
- **ConsultaEmendasDTO:** `codigoEmenda`, `ano` (int32), `tipoEmenda`, `autor`, `nomeAutor`, `numeroEmenda`, `localidadeDoGasto`, `funcao`, `subfuncao`, `valorEmpenhado`, `valorLiquidado`, `valorPago`, `valorRestoInscrito`, `valorRestoCancelado`, `valorRestoPago`. **Os valores são do tipo `string`.**
- **DocumentoRelacionadoEmendaDTO:** `id` (int32), `data`, `fase`, `codigoDocumento`, `codigoDocumentoResumido`, `especieTipo`, `tipoEmenda`.
- **DespesasPorDocumentoDTO:** `data`, `documento`, `documentoResumido`, `observacao`, `funcao`, `subfuncao`, `programa`, `acao`, `subTitulo`, `localizadorGasto`, `fase`, `especie`, `favorecido`, `codigoFavorecido`, `nomeFavorecido`, `ufFavorecido`, `valor` (**string**), `codigoUg`, `ug`, `codigoUo`, `uo`, `codigoOrgao`, `orgao`, `codigoOrgaoSuperior`, `orgaoSuperior`, `categoria`, `grupo`, `elemento`, `modalidade`, `numeroProcesso`, `planoOrcamentario`, `autor`, `favorecidoIntermediario` (bool), `favorecidoListaFaturas` (bool).

## Lacunas que o contrato não resolve (não presumir)
- **Formato textual dos valores monetários** (`valorPago`, `valor`): o OpenAPI diz só `string`. O parser deve ser estrito e falhar em formatos ambíguos. O formato será confirmado na primeira resposta real autenticada.
- **Formato de `data`:** não especificado no esquema.
- **Paginação:** `pagina` é obrigatória, mas o tamanho de página e o critério de fim não estão documentados. Hipótese a confirmar: iterar até receber uma página vazia, com limite máximo de páginas por execução.
- **Limites de taxa:** não constam no OpenAPI. Usar limite conservador (`min_interval_ms` = 2000 no catálogo) e respeitar 429 com `Retry-After`.

## Caso piloto (fixture com proveniência "resposta fornecida pelo usuário")
Documento `257001000012025OB070620` (FONTES.md): pagamento em 04/12/2025, R$ 227.282,00, emenda 71100002 (Bancada de Goiás), proposta 36000706769202500, processo 25000209909202519, ação 2E89, favorecido FMS Moiporá, CNPJ 11804208000180. Não é dado em tempo real. O plano de trabalho não foi fornecido.

## Convênios (etapa 07)
| Método e caminho | Parâmetros (documentados) | Resposta 200 |
|---|---|---|
| `GET /api-de-dados/convenios` | `pagina` (**obrigatório**), `codigoIBGE`, `uf`, `convenente`, `tipoConvenente`, `numero`, `situacao` (código), `tipoInstrumento` (código), datas de referência, de vigência e de liberação (DD/MM/AAAA), faixas de valor | array de `ConvenioDTO` |
| `GET /api-de-dados/convenios/id` | `id` (**obrigatório**) | `ConvenioDTO` |

Descrição oficial do endpoint: *"Filtros mínimos: Página (padrão = 1); Período de no máximo 1 dia"*. **A confirmar com chamada real:** se a consulta por `codigoIBGE` sem período é aceita. Hoje o conector consulta por `codigoIBGE` e itera `pagina` até receber uma página vazia.

**ConvenioDTO:** `id` (int), datas no formato `date` (ISO): `dataReferencia`, `dataInicioVigencia`, `dataFinalVigencia`, `dataPublicacao`, `dataUltimaLiberacao`, `dataConclusao`. Também: `dimConvenio {codigo, objeto, numero}`, `situacao`, `convenente {cpfFormatado, cnpjFormatado, nome, tipo, …}`, `municipioConvenente {codigoIBGE, nomeIBGE, uf {sigla, nome}}`, `orgao {codigoSIAFI, nome, …}`, `unidadeGestora {codigo, nome, …}`, `subfuncao {descricaoSubfuncap, funcao {descricaoFuncao}}` (com a grafia oficial), `tipoInstrumento {descricao}` e `numeroProcesso`. Os campos `valor`, `valorLiberado`, `valorContrapartida` e `valorDaUltimaLiberacao` são do tipo **`number`**: o cliente os lê como `Decimal`, nunca como float.

**Regras do conector:**
- O documento do convenente só é armazenado quando é CNPJ (14 dígitos). **CPF, mesmo mascarado, nunca é guardado** (LGPD).
- Datas incoerentes da fonte são preservadas e sinalizadas (`datas_inconsistentes`).
- A identidade é `(fonte, id externo)`: registros de fontes diferentes nunca são fundidos.

**Transferegov:** a API oficial ainda não foi verificada. A fonte continua `nao_verificado` no catálogo, sem conector.

## Sanções (etapa 09)
| Método e caminho | Parâmetros | Resposta |
|---|---|---|
| `GET /api-de-dados/ceis` | `codigoSancionado`, `nomeSancionado`, `orgaoSancionador`, datas, `pagina` (**obrigatório**) | array `CeisDTO` |
| `GET /api-de-dados/cnep` | os mesmos do CEIS | array `CnepDTO` (inclui `valorMulta`) |
| `GET /api-de-dados/cepim` | `cnpjSancionado`, `nomeSancionado`, `ufSancionado`, `orgaoEntidade`, `pagina` (**obrigatório**) | array `CepimDTO` |

O conector consulta **somente por CNPJ normalizado, com dígito verificador validado**. Registros cujo documento difere do CNPJ consultado são descartados (proteção contra homônimos e filtros imprecisos). Cada consulta vira uma execução (`sync_runs`, dataset `sancoes`, escopo = CNPJ), que é a base do comprovante.

O comprovante (`/api/v1/fornecedores/{cnpj}/sancoes`) traz ressalvas explícitas, entre elas a de que **ausência de registro não é certidão negativa**. Integração real pendente da chave nova (P2).
