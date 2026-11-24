# Handoff para refinamento visual Gemini (preliminar)
Estado: interface ainda não implementada (etapa 05). Existe apenas a página inicial da fundação.

## Identidade visual (tokens em `apps/web/src/app/globals.css`)
- Navy `#0B1424` / `#1A304C`, teal `#087E8B`, destaque `#36D4BD`, fundo claro `#F1F5F9`.
- Tokens semânticos: background, foreground, surface, surface-muted, border, muted-foreground,
  primary, accent, sidebar, success, warning, danger, focus-ring; raio base 0.375rem.
- Tema claro padrão; classe `.dark` para tema escuro. Algarismos tabulares no `body`.

## Páginas
| Rota | Estado |
|---|---|
| `/` | página da fundação com status real da API (`/api/v1/saude/pronto`) |

## Execução local
Ver `DESENVOLVIMENTO.md` (`pnpm --filter web dev`, API em `uv run uvicorn --factory virtusgov.api.app:create_app`).

## Restrições
Não alterar regras de negócio, autenticação, contratos de API nem valores oficiais. Sem dados fictícios.
