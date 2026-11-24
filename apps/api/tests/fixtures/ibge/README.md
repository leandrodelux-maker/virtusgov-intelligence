# Fixtures IBGE Localidades — proveniência
Respostas **reais** da API pública do IBGE, coletadas em 24/11/2026 por chamada direta:

| Arquivo | Requisição | Itens |
|---|---|---|
| `estados.json` | `GET https://servicodados.ibge.gov.br/api/v1/localidades/estados` | 27 |
| `estados-52-municipios-nivelado.json` | `GET https://servicodados.ibge.gov.br/api/v1/localidades/estados/52/municipios?view=nivelado` | 246 |

Os arquivos foram apenas reformatados (indentação), sem alterar o conteúdo. Testes que usam estas fixtures
**não validam** a fonte em tempo real; a validação real fica no teste marcado `externo` e em
`docs/INTEGRACOES-VALIDADAS.md`.
