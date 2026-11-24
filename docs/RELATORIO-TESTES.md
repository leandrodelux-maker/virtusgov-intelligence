# Relatório de testes
Somente resultados realmente executados. "Pulado" = **não executado**, nunca aprovado.

## Etapa 01 — 24/11/2026 (Windows 10, Python 3.14.10, Node 24.21.0, pnpm 12.23.0)
| Verificação | Comando | Resultado |
|---|---|---|
| Lint Python | `uv run ruff check .` / `ruff format --check .` | aprovado |
| Tipos Python | `uv run mypy` (strict, 18 arquivos) | aprovado |
| Testes unitários | `uv run pytest -q` | **23 aprovados** (inclui worker sem handlers) |
| Testes de banco (`tests/db`, 12) | `uv run pytest -q` contra PostgreSQL **17.12 real** (portátil, cluster de testes 127.0.0.1:54318) | **12 aprovados, 0 pulados** — migração em banco vazio, downgrade/upgrade, atributos dos papéis, runtime sem DDL, dono `virtus_owner`, auditoria append-only, dedupe, 2 workers concorrentes (20 jobs, 0 duplicados), dead letter, lease expirado + fencing, reaper |
| Fluxo real de bootstrap | `psql -f infra/postgres/roles.sql` (variáveis como no contêiner) + `alembic upgrade head` (CLI, papel migrator) | aprovado; reaplicação idempotente; `alembic current` = `0001 (head)` |
| Fumaça API | uvicorn com `virtus_runtime` real | `/saude/vivo` 200, `/saude/pronto` 200, 404 em problem+json com `X-Request-Id`; nenhuma senha no log |
| Fumaça worker | `Worker.run_once` com `virtus_ingestion` real | job sem handler → `queued` + `LookupError` registrado; com handler → `succeeded` na 2ª tentativa |
| Sintaxe SQL PG17 (sem servidor) | `tests/unit/test_migration_sql.py` (pglast 7.24 / parser 17.7) | aprovado: upgrade, downgrade e `roles.sql` |
| Contrato OpenAPI | `tests/unit/test_openapi_export.py` + `pnpm --filter @virtusgov/contracts check` | aprovado (determinístico e sincronizado) |
| Lint web | `pnpm lint` (ESLint 10, 113 regras ativas) | aprovado, 0 avisos |
| Typecheck web/contratos | `pnpm typecheck` | aprovado |
| Build web | `pnpm build` (standalone) | aprovado; `server.js` gerado |
| Compose | `docker compose config -q` (dev e prod, env fictício) | aprovado; prod sem portas publicadas |
| Auditoria Python | `pip-audit -r <uv export> --disable-pip --strict` (66 pacotes) | nenhuma vulnerabilidade conhecida |
| Auditoria JS | `pnpm audit --prod --audit-level high` | nenhuma vulnerabilidade conhecida |
| Build de imagens Docker e `docker compose up` | — | **não executado neste computador** (sem Docker por decisão do usuário; validar no ambiente de publicação) |
| CI GitHub Actions | — | **não executado** (sem remote/push autorizado) |
