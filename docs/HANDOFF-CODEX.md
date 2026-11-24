# Handoff para auditoria Codex (preliminar)
Atualizado ao fim de cada etapa. Estado: **etapa 01 parcialmente concluída** (24/11/2026).

## Arquitetura
Ver `adr/0001-arquitetura.md` e `DECISOES-ARQUITETURA.md`. Serviços: web (Next 16.4), api (FastAPI), worker (mesma imagem), postgres 17.12.

## Estrutura do repositório
```
apps/api      pacote Python `virtusgov` (api, worker, queue, db, scripts), migrations/, tests/{unit,db}
apps/web      Next.js App Router (tokens de design em src/app/globals.css)
apps/worker   README (worker usa a imagem/pacote da API)
packages/contracts  openapi.json + schema.d.ts gerado + cliente openapi-fetch
infra/        Dockerfiles, postgres/roles.sql e init
```

## Pontos críticos para revisar
1. `infra/postgres/roles.sql`: atributos dos papéis, GRANT CONNECT/CREATE, BYPASSRLS só no backup.
2. `migrations/env.py`: `SET ROLE virtus_owner` em sessão antes das transações por migração.
3. `virtusgov/queue/jobs.py`: corrida em `claim` (CTE + SKIP LOCKED), fencing em `complete/fail`, `reap_expired`.
4. Migração 0001: grants mínimos por papel; trigger append-only em `audit.events`.

## Testes
Ver `RELATORIO-TESTES.md`. **Atenção:** os 12 testes de banco ainda não foram executados (bloqueio B1).

## Problemas conhecidos
- Peer warnings ESLint 10 × plugins (E01-2). `audit.events` ainda sem RLS por organização (etapa 02).
