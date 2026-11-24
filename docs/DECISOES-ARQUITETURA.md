# Registro de decisões de arquitetura
Índice e emendas. Decisões estruturais completas: [adr/0001-arquitetura.md](adr/0001-arquitetura.md).

| # | Data | Decisão | Motivo / evidência |
|---|---|---|---|
| ADR 0001 | 24/11/2026 | Arquitetura base (D1–D13) | etapa 00 |
| E01-1 | 24/11/2026 | **Node 24 local, Node 26 LTS nos contêineres** | Next.js 16.4.6 exige `node >=20.9.0`; instalar Node 26 via winget substituiria o Node do sistema e afetaria outros projetos do usuário. CI e imagens usam `.node-version` = 26. |
| E01-2 | 24/11/2026 | **ESLint 10.15.0** (não 9) | ESLint 9 marcado como "no longer supported" no npm. Plugins de `eslint-config-next` declaram peer só até 9, mas verificado: 113 regras carregadas (react, react-hooks, jsx-a11y, import, @next/next, @typescript-eslint) e lint executado sem erro. Peer warning aceito e monitorado. |
| E01-3 | 24/11/2026 | **TypeScript 5.9.3 apenas em `packages/contracts`** | `openapi-typescript` 7.13.0 (última) declara peer `typescript ^5.x`. Web segue em TS 6.0.3 (ADR D5). |
| E01-4 | 24/11/2026 | **httpx2** (pydantic) no lugar de httpx nos testes | Starlette 1.10 emite deprecação para httpx e importa `httpx2`. Pacote verificado em pypi.org (pydantic/httpx2). |
| E01-5 | 24/11/2026 | Versões publicadas há ≥ ~7 dias; **sem `minimumReleaseAgeExclude`** | pnpm 12 bloqueia pacotes recém-publicados; em vez de excluir a proteção, foram fixadas versões maduras (`@tanstack/react-query` 5.108.0, `lucide-react` 1.74.0). |
| E01-6 | 24/11/2026 | Validação de SQL **sem servidor** com `pglast` 7.24 (parser PostgreSQL 17.7) | Complementa (não substitui) os testes `db`; garante sintaxe PG17 das migrações e de `roles.sql`. |
| E01-7 | 24/11/2026 | Alembic conecta como `virtus_migrator` e executa `SET ROLE virtus_owner`; tabela de versão em `app_meta` | Objetos sempre pertencem a `virtus_owner`; migrator não é dono direto. |
| E01-8 | 24/11/2026 | `virtus_backup` com `BYPASSRLS` + `pg_read_all_data`, somente leitura | `pg_dump` falha em tabelas com FORCE RLS sem BYPASSRLS. Credencial de custódia restrita (OPERACAO.md). |
| E01-9 | 24/11/2026 | Payload de job com chave sensível é **rejeitado** (não redigido) | Redigir silenciosamente corromperia dados; DADOS.md proíbe segredos no payload. |
| E01-11 | 24/11/2026 | **PostgreSQL 17.12 portátil (EDB) para dev e testes neste computador, em dois clusters** (dev 54317, teste 54318), só em 127.0.0.1 | Docker indisponível (WSL desativado) e usuário optou por não usar Docker aqui; papéis valem para o cluster inteiro e os testes redefinem senhas, então testes não podem compartilhar o cluster de dev. Produção continua em contêiner `postgres:17.12-trixie`. |
| E01-12 | 24/11/2026 | Worker só reivindica tipos de job com handler registrado | Defeito encontrado no teste de fumaça: sem handlers, consumia qualquer job e gastava tentativas. |
| E01-10 | 24/11/2026 | GitHub Actions fixadas por **SHA de commit** | Reduz risco de supply chain (tags mutáveis). |
