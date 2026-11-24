# Relatório de testes
Somente resultados realmente executados. "Pulado" = **não executado**, nunca aprovado.

## Etapa 01 — 24/11/2026 (Windows 10, Python 3.14.10, Node 24.21.0, pnpm 12.23.0)
| Verificação | Comando | Resultado |
|---|---|---|
| Lint Python | `uv run ruff check .` / `ruff format --check .` | aprovado |
| Tipos Python | `uv run mypy` (strict, 18 arquivos) | aprovado |
| Testes unitários | `uv run pytest -q` | **22 aprovados** |
| Testes de banco (`tests/db`, 12) | `uv run pytest -q` | **12 PULADOS — não executados** (sem PostgreSQL disponível: Docker Desktop não inicia porque o serviço `LxssManager`/WSL está desativado) |
| Sintaxe SQL PG17 (sem servidor) | `tests/unit/test_migration_sql.py` (pglast 7.24 / parser 17.7) | aprovado: upgrade, downgrade e `roles.sql` |
| Contrato OpenAPI | `tests/unit/test_openapi_export.py` + `pnpm --filter @virtusgov/contracts check` | aprovado (determinístico e sincronizado) |
| Lint web | `pnpm lint` (ESLint 10, 113 regras ativas) | aprovado, 0 avisos |
| Typecheck web/contratos | `pnpm typecheck` | aprovado |
| Build web | `pnpm build` (standalone) | aprovado; `server.js` gerado |
| Compose | `docker compose config -q` (dev e prod, env fictício) | aprovado; prod sem portas publicadas |
| Auditoria Python | `pip-audit -r <uv export> --disable-pip --strict` (66 pacotes) | nenhuma vulnerabilidade conhecida |
| Auditoria JS | `pnpm audit --prod --audit-level high` | nenhuma vulnerabilidade conhecida |
| Build de imagens Docker | — | **não executado** (daemon indisponível) |
| `docker compose up`, readiness real, migração em banco vazio | — | **não executado** (daemon indisponível) |
| CI GitHub Actions | — | **não executado** (sem remote/push autorizado) |
