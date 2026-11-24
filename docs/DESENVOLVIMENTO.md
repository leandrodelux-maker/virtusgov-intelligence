# Guia de desenvolvimento local

## Pré-requisitos
- Python 3.14 via uv (`uv python install 3.14`), uv 0.13.x.
- Node ≥ 24 (contêineres usam Node 26 LTS) e pnpm 12.23.0 (`npm i -g pnpm@12.23.0`).
- Docker Desktop com WSL2 ativo para compose e para os testes `db`.

## Backend (apps/api)
```bash
cd apps/api
uv sync                                   # instala dependências do uv.lock
uv run ruff check . && uv run ruff format --check .
uv run mypy                               # modo strict
uv run pytest -q                          # testes `db` PULAM sem TEST_DATABASE_URL
TEST_DATABASE_URL=postgresql+psycopg://postgres:<senha>@127.0.0.1:5432/postgres uv run pytest -q
uv run python -m virtusgov.scripts.export_openapi   # atualiza packages/contracts/openapi.json
```
Auditoria: `uv export --frozen --no-emit-project --all-groups -o reqs.txt && uv run pip-audit -r reqs.txt --disable-pip --strict`.

Testes `db` criam um banco `virtus_test_<hex>` descartável, aplicam `infra/postgres/roles.sql` e as
migrações como `virtus_migrator`, e removem o banco ao final. Use **somente** servidor local
descartável (o fixture recusa hosts remotos).

## Frontend e contratos
```bash
pnpm install
pnpm contracts:generate     # openapi.json → packages/contracts/src/schema.d.ts
pnpm lint && pnpm typecheck && pnpm build
```

## Stack completa (compose)
```bash
cp .env.example .env        # preencha senhas URL-safe: openssl rand -hex 24
docker compose up --build   # postgres → migrate (one-shot) → api/worker → web
```
- Web: http://127.0.0.1:3000 · API: http://127.0.0.1:8000/api/v1/docs (fora de produção).
- Postgres publicado só em `127.0.0.1:5432` no dev. `compose.prod.yaml` não publica portas do banco.
- Papéis são criados na **primeira** inicialização do volume (`infra/postgres/init/10-roles.sh`).
  Para recriar em dev: `docker compose down` e remova o volume `virtusgov_pgdata` manualmente
  (nunca em produção).

## Convenções
- Uma branch por etapa (`etapa-XX`); commits pequenos; sem push/deploy sem autorização.
- Toda tabela nova em `workspace` exige RLS + teste com papel runtime (etapa 02 em diante).
- Contrato: mudou rota/modelo → exporte o OpenAPI e regenere o cliente TS (teste e CI falham se divergir).
