# Handoff para refinamento visual Gemini (preliminar)
Estado: telas de autenticação implementadas (etapa 02); shell com sidebar, dashboards e módulos na etapa 05.

## Identidade visual (tokens em `apps/web/src/app/globals.css`)
- Navy `#0B1424` / `#1A304C`, teal `#087E8B`, destaque `#36D4BD`, fundo claro `#F1F5F9`.
- Tokens semânticos: background, foreground, surface, surface-muted, border, muted-foreground,
  primary, accent, sidebar, success, warning, danger, focus-ring; raio base 0.375rem.
- Tema claro padrão; classe `.dark` para tema escuro. Algarismos tabulares no `body`.

## Páginas
| Rota | Estado |
|---|---|
| `/` | redireciona: com cookie de sessão → `/painel`; sem → `/entrar` |
| `/entrar`, `/recuperar-senha`, `/redefinir-senha`, `/convite`, `/verificacao`, `/seguranca/mfa`, `/selecionar-organizacao` | layout de autenticação em duas colunas (identidade navy + formulário); coluna única no mobile |
| `/painel` | página protegida mínima (usuário, organização, papel, MFA) com estado vazio honesto |

Componentes base em `apps/web/src/components/ui/` (button, input, label, field-error, alert, text-field, password-field) no estilo shadcn/ui. Tokens novos: `--input` (borda ≥ 3:1) e `--primary-hover` (contraste AA no hover).

## Capturas
`docs/capturas/etapa-02/entrar-1440.png`, `docs/capturas/etapa-02/painel-360.png` (fluxo real com API e banco).

## Pontos de melhoria visual sugeridos
- Tipografia final (P7) — hoje fonte do sistema.
- `/seguranca/mfa` usa o layout de autenticação mesmo quando aberta do painel (até existir o shell da etapa 05).
- QR code do MFA não implementado (sem dependência nova); hoje mostra a chave em blocos e o link `otpauth:`.

## Execução local
Ver `DESENVOLVIMENTO.md` (`pnpm --filter web dev`, API em `uv run uvicorn --factory virtusgov.api.app:create_app`).

## Restrições
Não alterar regras de negócio, autenticação, contratos de API nem valores oficiais. Sem dados fictícios.
