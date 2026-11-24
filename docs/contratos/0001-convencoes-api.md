# Contratos iniciais — convenções da API v1
Data: 24/11/2026 (etapa 00). Este documento é normativo para as etapas 01+. Os endpoints listados são **planejados**, não implementados. Integrações externas ficam em `docs/integrations/` e só são escritas após validação oficial.

## Base
- Prefixo `/api/v1`, mesma origem do frontend. JSON UTF-8. Nomes de campos em `snake_case`.
- O OpenAPI gerado pelo FastAPI é a fonte da verdade, exportado em `packages/contracts/openapi.json`.
- Autenticação por cookie de sessão. Métodos que alteram estado exigem `X-CSRF-Token`.
- Toda resposta inclui o cabeçalho `X-Request-Id`, que aparece também nos logs.

## Tipos
| Conceito | Representação JSON | Banco |
|---|---|---|
| Dinheiro | string decimal `"227282.00"` (nunca número) | `NUMERIC(18,2)` |
| Data de negócio | `"2025-12-04"` (ISO 8601 date) | `date` |
| Instante | `"2026-11-24T13:00:00Z"` (UTC) | `timestamptz` |
| Identificadores oficiais (CNPJ, IBGE, emenda, OB, processo) | string, preservando zeros à esquerda | `text` |
| IDs internos | UUID v7 string | `uuid` |
| Dado ausente | `null` (diferente de `"0.00"`) | `NULL` |

Os dados oficiais exibidos carregam o bloco `proveniencia`: `{ "fonte": "...", "url": "...", "coletado_em": "...", "data_referencia": "...", "versao": "..." }`.

## Paginação
- Listas usam paginação por cursor (keyset): `?limit=50&cursor=<opaco>`, com limite máximo de 200. A resposta tem o formato `{ "items": [...], "next_cursor": "..." | null }`.
- Contagem total só quando for barata e pedida explicitamente (`?incluir_total=true`).
- Exportações grandes (CSV) rodam como job assíncrono, com proteção contra formula injection.

## Filtros
Os filtros vão na query string e espelham a URL da interface (ex.: `?ano=2025&uf=GO&municipio_ibge=<código IBGE de 7 dígitos, obtido da API IBGE na etapa 03>`). Valores inválidos retornam 422.

## Erros
Formato **RFC 9457** (`application/problem+json`): `{ "type", "title", "status", "detail", "instance", "request_id", "errors"?: [{ "campo", "mensagem" }] }`. As mensagens ficam em PT-BR e não contêm dados sensíveis nem stack trace.

| Status | Uso |
|---|---|
| 400 | requisição malformada |
| 401 | sem sessão válida |
| 403 | sem permissão ou CSRF inválido |
| 404 | inexistente **ou** de outro tenant (não revela existência) |
| 409 | conflito ou versão desatualizada |
| 413 | upload acima do limite |
| 422 | validação |
| 429 | rate limit, com `Retry-After` |

## Tenant
A organização ativa é escolhida pelo usuário (`POST /api/v1/sessao/organizacao`) e validada no servidor contra o membership. Nunca é aceita como autoridade em parâmetro de rota ou corpo.

## Endpoints planejados do MVP (assinatura a confirmar na etapa de implementação)
| Etapa | Recurso |
|---|---|
| 01 | `GET /api/v1/saude/vivo`, `GET /api/v1/saude/pronto` (sem detalhes internos) |
| 02 (**implementado**) | `POST /auth/login`, `POST /auth/logout`, `POST /auth/recuperacao`, `POST /auth/redefinicao`, `POST /auth/senha`, `POST /auth/mfa/{configurar,ativar,verificar}`, `GET /sessao`, `POST /sessao/organizacao`, `GET /organizacao/membros`, `PATCH /organizacao/membros/{usuario_id}`, `GET/POST /organizacao/convites`, `DELETE /organizacao/convites/{id}`, `POST /convites/aceitar`, `GET /organizacao/auditoria`, `GET/POST /buscas-salvas`, `PATCH/DELETE /buscas-salvas/{id}`, `GET/POST /admin/organizacoes`, `POST /admin/organizacoes/{id}/convites`, `PATCH /admin/usuarios/{id}/status`, `POST /admin/usuarios/{id}/mfa/redefinir` — rotas de tenant usam a organização **da sessão** (E02-8) |
| 03 | `GET /fontes`, `GET /integracoes` (freshness/status), `POST /integracoes/{id}/reprocessar` (restrito), `GET /municipios` |
| 04 | `GET /emendas`, `GET /emendas/{id}`, `GET /emendas/{id}/documentos`, `GET /documentos-financeiros/{codigo}` |
| 06 | `/dossies`, `/dossies/{id}/documentos` (upload/versões/download autorizado), `/planos`, `/elegibilidade`, `/lancamentos`, `/conciliacoes` |

Os demais módulos (07–14) definem seus recursos na própria etapa, seguindo estas convenções.
