# Guia de desenvolvimento local

## Pré-requisitos
- Python 3.14 via uv (`uv python install 3.14`), uv 0.13.x.
- Node ≥ 24 (contêineres usam Node 26 LTS) e pnpm 12.23.0 (`npm i -g pnpm@12.23.0`).
- PostgreSQL 17: **sem Docker**, use o PostgreSQL portátil abaixo; com Docker, use o compose.

## PostgreSQL 17 portátil (sem Docker, Windows)
Binários oficiais EDB 17.12 extraídos em `%LOCALAPPDATA%\virtusgov-tools\pg17` (sem instalação, sem admin).
Dois clusters, porque papéis valem para o cluster inteiro e os testes redefinem as senhas dos papéis:
| Perfil | Porta | Uso | Configuração |
|---|---|---|---|
| `dev` | 127.0.0.1:54317 | executar API/worker localmente | `.env` (raiz, não versionado) |
| `teste` | 127.0.0.1:54318 | testes `db` (bancos descartáveis) | `.env.test.local` (gerado, não versionado) |

```powershell
powershell -ExecutionPolicy Bypass -File scripts\postgres-portatil.ps1 -Acao inicializar -Perfil dev
powershell -ExecutionPolicy Bypass -File scripts\postgres-portatil.ps1 -Acao iniciar -Perfil dev
powershell -ExecutionPolicy Bypass -File scripts\postgres-portatil.ps1 -Acao inicializar -Perfil teste   # gera .env.test.local
powershell -ExecutionPolicy Bypass -File scripts\postgres-portatil.ps1 -Acao iniciar -Perfil teste
powershell -ExecutionPolicy Bypass -File scripts\postgres-portatil.ps1 -Acao parar -Perfil dev           # status | parar
```
Banco de desenvolvimento (uma vez): crie o banco, aplique `infra/postgres/roles.sql` com `psql -v` (mesmas
variáveis do `infra/postgres/init/10-roles.sh`) e rode `uv run alembic upgrade head` com as variáveis do `.env`.

**Banco remoto:** para apontar a aplicação a um PostgreSQL 17 remoto, edite no `.env` as URLs
`MIGRATION_DATABASE_URL`, `DATABASE_URL`, `INGESTION_DATABASE_URL` e `BACKUP_DATABASE_URL`
(host, porta, senhas). Os testes `db` **nunca** usam banco remoto: o fixture recusa hosts não locais.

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

## Autenticação em desenvolvimento (etapa 02)
- **Administrador da plataforma** (não há cadastro público): a partir de `apps/api`, com as variáveis do `.env` carregadas,
  `VIRTUS_ADMIN_SENHA='<senha forte>' uv run python -m virtusgov.scripts.criar_admin --email voce@orgao.gov.br --nome "Seu Nome"`
  (sem `VIRTUS_ADMIN_SENHA`, a senha é pedida no terminal). Promove um usuário existente sem trocar a senha.
- Neste computador já existe o admin de desenvolvimento `admin.dev@virtusgov.local`; a senha está em
  `%LOCALAPPDATA%\virtusgov-tools\dev-admin.txt` (fora do repositório). Uso exclusivo local.
- **E-mails** (convites e recuperação) em dev: `MAIL_BACKEND=arquivo` grava `.eml` em `MAIL_FILE_DIR`
  (`%LOCALAPPDATA%\virtusgov-tools\emails`). Os links trazem o token no fragmento (`#token=`).
- Fluxo inicial: admin da plataforma entra → `POST /api/v1/admin/organizacoes` → convida o administrador da
  organização (`POST /api/v1/admin/organizacoes/{id}/convites`) → a pessoa aceita em `/convite#token=...`.
- MFA: obrigatório para admins só em `APP_ENV=staging|production`; em dev é opcional (requer `MFA_ENCRYPTION_KEY`).
- Cookie de sessão `__Host-virtus_session` é `Secure`: navegadores o aceitam em `http://localhost`; em outros hosts use https.

## Dados públicos e integrações (etapa 03)
- Sincronizar agora (mesmo caminho da fila/worker), a partir de `apps/api` com o `.env` carregado:
  `uv run python -m virtusgov.scripts.sincronizar ibge.localidades [--uf 52]`
- Worker contínuo: `uv run python -m virtusgov.worker` (agenda o IBGE mensalmente).
- Validação real das fontes (internet): `RUN_EXTERNAL=1 uv run pytest tests/externo -q`.
- Fontes sem contrato verificado ficam `nao_verificado` no catálogo e não sincronizam.

## CGU (etapa 04) — somente com chave NOVA autorizada (P2)
1. Coloque a chave em `CGU_API_KEY` no `.env` (nunca no Git).
2. Valide manualmente o contrato com uma consulta real e registre a evidência em `docs/integrations/cgu.md` (formato de valores/datas e paginação — P15).
3. Só então ative a fonte (`public_data.sources.status = 'ativo'`, com `contract_doc` e `contract_verified_at`) e rode:
   `uv run python -m virtusgov.scripts.sincronizar cgu.api --ano 2025 --codigo-emenda <código>`.
