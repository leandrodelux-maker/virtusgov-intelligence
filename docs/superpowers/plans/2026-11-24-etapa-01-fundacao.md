# Etapa 01 — Fundação do monorepo: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** monorepo executável com API FastAPI, worker com fila PostgreSQL, web Next.js, contratos OpenAPI→TS, migração inicial com papéis separados, Dockerfiles, compose e CI.

**Architecture:** um projeto Python (`apps/api`, pacote `virtusgov`) com entrypoints API e worker; Next.js em `apps/web` com proxy `/api/v1` na mesma origem; `packages/contracts` gerado do OpenAPI. PostgreSQL 17.12 com cinco papéis; Alembic executa como `virtus_migrator` com `SET ROLE virtus_owner`.

**Tech Stack:** Python 3.14, uv, FastAPI 0.165, SQLAlchemy 2.1, Alembic 1.20, psycopg 3.3, structlog; Node 24 local / 26 em container, pnpm 12, Next.js 16.4, React 19.3, TypeScript 6.0, Tailwind 4.3; PostgreSQL 17.12.

**Spec:** prompts/01-fundacao.md, docs/adr/0001-arquitetura.md, docs/contratos/0001-convencoes-api.md, DADOS.md, OPERACAO.md

## Global Constraints
- PostgreSQL `17.12-trixie`; nunca `latest`. Sem Supabase, Redis, pgvector, PgBouncer.
- Papéis: `virtus_owner` (NOLOGIN), `virtus_migrator`, `virtus_runtime` (sem DDL, NOBYPASSRLS, não proprietário), `virtus_ingestion`, `virtus_backup`.
- Rotas sob `/api/v1`; erros `application/problem+json` (RFC 9457) em PT-BR; cabeçalho `X-Request-Id`.
- Dinheiro `NUMERIC(18,2)`/`Decimal`; timestamps `timestamptz` UTC; IDs `uuid` v7 gerados no app.
- Pool: `pool_size=5`, `max_overflow=0` por processo.
- Porta 5432 só em `127.0.0.1` no dev; sem `ports` no compose de produção.
- Logs JSON sem segredos (redação de `password`, `token`, `secret`, `authorization`, `cookie`, `cpf`, `api_key`).

## Review Focus
- Banco indisponível → `/saude/pronto` responde 503 problem+json sem detalhe interno (teste unitário com engine falha).
- Dois workers disputando a mesma fila → cada job é reivindicado uma vez (teste `db` com duas conexões).
- Job que falha repetidamente → vai para `dead_letters` após `max_attempts` (teste `db`).
- Lease expirado (worker morreu) → job volta a ser reivindicável (teste `db`).
- `dedupe_key` repetido enquanto job ativo → não cria job duplicado (teste `db`).

---

### Task 1: Esqueleto Python, configuração, logs e app FastAPI
**Files:** `apps/api/pyproject.toml`, `apps/api/src/virtusgov/{__init__,config,logging,ids}.py`, `apps/api/src/virtusgov/api/{app,errors,middleware,health}.py`, `apps/api/tests/unit/test_{health,errors,logging,ids}.py`
**Produces:** `create_app(settings: Settings | None = None, engine: Engine | None = None) -> FastAPI`; `Settings` (pydantic-settings, `env_prefix=""`); `new_id() -> uuid.UUID` (uuid7); `redact(dict) -> dict`.
- [ ] Testes: `GET /api/v1/saude/vivo` → 200 `{"status":"ok"}`; `/saude/pronto` com engine que lança `OperationalError` → 503 `application/problem+json`, corpo sem a mensagem da exceção; rota inexistente → 404 problem+json com `request_id`; `X-Request-Id` ecoado quando válido e gerado quando ausente/inválido; `redact({"password":"x","nested":{"token":"y"}})` mascara ambos; `new_id().version == 7`.
- [ ] Implementar e rodar `uv run pytest tests/unit -q`, `uv run ruff check`, `uv run mypy src`.

### Task 2: Banco — engine, Alembic, papéis e migração inicial
**Files:** `apps/api/src/virtusgov/db/{engine,session}.py`, `apps/api/alembic.ini`, `apps/api/migrations/{env.py,script.py.mako,versions/0001_fundacao.py}`, `infra/postgres/init/01-roles.sh`, `apps/api/tests/db/{conftest,test_migrations,test_roles}.py`
**Produces:** `make_engine(url: str) -> Engine`; schemas `core, public_data, workspace, ingestion, audit`; tabelas `ingestion.jobs`, `ingestion.dead_letters`, `audit.events`.
- [ ] Testes `db` (pulados sem `TEST_DATABASE_URL`, nunca contados como aprovados): `alembic upgrade head` em banco vazio e `downgrade base`; `virtus_runtime` recebe `InsufficientPrivilege` em `CREATE TABLE core.x`; `rolbypassrls=false` e `rolsuper=false` para runtime/ingestion; dono das tabelas é `virtus_owner`; runtime não consegue `UPDATE/DELETE` em `audit.events` (append-only).

### Task 3: Fila PostgreSQL e worker
**Files:** `apps/api/src/virtusgov/queue/jobs.py`, `apps/api/src/virtusgov/worker/__main__.py`, `apps/api/tests/unit/test_backoff.py`, `apps/api/tests/db/test_queue.py`
**Produces:** `enqueue(conn, type: str, payload: dict, *, dedupe_key: str | None, run_after: datetime | None, max_attempts: int = 5) -> UUID | None`; `claim(conn, worker_id: str, lease: timedelta, types: list[str] | None) -> Job | None`; `complete(conn, job_id, worker_id) -> bool`; `fail(conn, job_id, worker_id, error: str) -> Literal["retry","dead"]`; `backoff_seconds(attempt: int, base=30, cap=3600, rng) -> float`.
- [ ] Testes: backoff cresce exponencialmente e respeita teto com jitter em [0.5x, 1x]; erro truncado e redigido em `last_error`; `db`: os cinco itens do Review Focus.
- [ ] Worker: loop com `claim`, handlers registrados por tipo, encerramento gracioso em SIGTERM/SIGINT; scheduler com `pg_try_advisory_lock`.

### Task 4: Contratos OpenAPI → TypeScript
**Files:** `apps/api/src/virtusgov/scripts/export_openapi.py`, `packages/contracts/{package.json,openapi.json,src/schema.d.ts,src/index.ts}`
- [ ] `uv run python -m virtusgov.scripts.export_openapi ../../packages/contracts/openapi.json`; `pnpm --filter @virtusgov/contracts generate`; teste: export é determinístico (duas execuções idênticas).

### Task 5: Web Next.js
**Files:** `package.json`, `pnpm-workspace.yaml`, `apps/web/{package.json,next.config.ts,tsconfig.json,eslint.config.mjs,postcss.config.mjs,components.json}`, `apps/web/src/app/{layout,page,globals.css}`, `apps/web/src/lib/utils.ts`
- [ ] `lang="pt-BR"`, tokens da paleta do ADR em `globals.css`, rewrite `/api/v1/:path*` → `${API_INTERNAL_URL}`, `output: "standalone"`; página inicial sem dados fictícios exibindo estado da API via `/api/v1/saude/pronto`.
- [ ] `pnpm -r lint`, `pnpm -r typecheck`, `pnpm --filter web build` passam.

### Task 6: Docker, compose e CI
**Files:** `infra/docker/{api,web}.Dockerfile`, `.dockerignore`, `compose.yaml`, `compose.prod.yaml`, `.github/workflows/ci.yml`
- [ ] Imagens multi-stage, usuário não-root, `HEALTHCHECK`; compose dev: `postgres` (`127.0.0.1:5432`), `migrate` (one-shot), `api`, `worker`, `web`; rede `backend` `internal: true`; prod sem `ports` no postgres.
- [ ] `docker compose -f compose.yaml config -q` e `-f compose.prod.yaml config -q` válidos; CI com serviço `postgres:17.12-trixie` executa ruff, mypy, pytest (incl. `db`), alembic, eslint, tsc, build, diff do OpenAPI, `pip-audit` e `pnpm audit`.

### Task 7: Documentação e STATUS
- [ ] `docs/DESENVOLVIMENTO.md` (comandos), docs de handoff/progresso exigidos, STATUS.md com resultados reais; commit `feat(foundation): bootstrap PostgreSQL 17 architecture`.
