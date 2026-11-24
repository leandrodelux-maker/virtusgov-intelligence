# Contrato de integração — IBGE Localidades (API v1)
**Status:** contrato validado na documentação oficial e por chamada real em 24/11/2026.

## Fonte
- Documentação: https://servicodados.ibge.gov.br/api/docs/localidades (lida em 24/11/2026 via Firecrawl; o `curl` direto recebeu 403 na etapa 00).
- Autenticação: nenhuma (API pública). Licença: dados públicos do IBGE.
- Base: `https://servicodados.ibge.gov.br/api/v1/localidades`

## Endpoints usados
| Uso | Método e caminho | Parâmetros documentados |
|---|---|---|
| UFs | `GET /estados` | `orderBy=nome` (padrão: por `id`), `view=nivelado` |
| Municípios de uma ou mais UFs | `GET /estados/{UF}/municipios` | `{UF}`: um ou mais ids separados por `\|`; `orderBy`, `view=nivelado` |
| Todos os municípios | `GET /municipios` | `orderBy`, `view=nivelado` |
| Município(s) por id | `GET /municipios/{municipio}` | um ou mais ids separados por `\|` |

**Paginação:** a documentação não descreve paginação; as respostas são arrays completos (GO: 246 itens, cerca de 106 KB).
**Limites de taxa:** não documentados → o conector aplica limite conservador próprio (1 req/s), timeout e retry com backoff só para 429/5xx.

## Formato (verificado por chamada real)
`GET /estados` → 27 itens com as chaves `id` (número), `nome`, `sigla` e `regiao {id, sigla, nome}`. Exemplo real: `{"id": 52, "sigla": "GO", "nome": "Goiás", "regiao": {"id": 5, "sigla": "CO", "nome": "Centro-Oeste"}}`.

`GET /estados/52/municipios?view=nivelado` → 246 itens com as chaves:
`municipio-id` (número), `municipio-nome`, `UF-id`, `UF-sigla`, `UF-nome`, `microrregiao-id`, `microrregiao-nome`,
`mesorregiao-id`, `mesorregiao-nome`, `regiao-imediata-id`, `regiao-imediata-nome`, `regiao-intermediaria-id`,
`regiao-intermediaria-nome`, `regiao-id`, `regiao-sigla`, `regiao-nome`.

Caso piloto confirmado: **Moiporá/GO = `5213400`**.

## Regras do conector
- O código IBGE é armazenado como **texto de 7 dígitos** (`^[0-9]{7}$`), mesmo chegando como número.
- O payload original vai para `public_data.source_records`, com hash SHA-256, data da coleta e versão. O upsert é idempotente por `municipio-id`.
- Mudança de nome ou de região gera nova versão do registro; nada é apagado silenciosamente.
- O `User-Agent` é genérico (`VirtusGov/<versão>`), sem dados do usuário.
