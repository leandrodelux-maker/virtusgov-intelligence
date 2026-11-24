# Handoff para auditoria Codex (preliminar)
Atualizado ao fim de cada etapa. Estado: **etapas 01 e 02 concluídas** (24/11/2026); revisão Codex pendente para a 02 (REVISOES.md).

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
### Etapa 02 (prioridade máxima — isolamento multi-tenant)
1. `migrations/versions/0002_identidade.py`: policies `TO virtus_runtime` (exigem `core.current_member_role()`), privilégios por coluna, funções `SECURITY DEFINER` (amarração a `core.current_user_id()`, `search_path`), trigger `guard_last_admin`.
2. `virtusgov/api/context.py`: `resolve_session`, `session_tx` (contexto só da sessão), `check_csrf`, rate limit em transação própria.
3. `virtusgov/api/routes/auth.py`: login (tempo constante, bloqueio, rehash, criação de sessão), MFA (cifra + anti-replay), recuperação/redefinição.
4. `virtusgov/api/routes/organizacao.py`: convites (token no fragmento, savepoint para conflito), aceite (`core.accept_invitation`), membros, auditoria (keyset).
5. Modelo de ameaça e limites conhecidos em `SEGURANCA.md` (GUC × execução arbitrária de SQL; `forwarded-allow-ips`).
### Etapa 06
1. `virtusgov/security/uploads.py` e `virtusgov/storage.py`: detecção de tipo, zip bomb, sanitização, caminho físico.
2. `virtusgov/api/routes/dossies.py`: leitura do corpo com limite, versionamento com `FOR UPDATE`, download com verificação de hash, regras de evidência, relatório com ressalvas.
3. Migração 0005: CHECKs de evidência, FKs compostas, ausência de DELETE nas tabelas sujeitas a retenção.
### Etapa 05 (backend)
1. `routes/visao_geral.py` (somas sobre documentos distintos) e `routes/emendas.py` (`/emendas/exportar`).
### Etapa 04
1. `virtusgov/ingestion/cgu.py`: parsers estritos (`parse_valor`, `parse_data`, `parse_fase`), DTOs do OpenAPI, paginação até página vazia (hipótese P15), dedupe de documentos.
2. `virtusgov/api/routes/emendas.py`: soma por fase sobre documentos distintos, saldo nunca inferido, filtros parametrizados.
3. Migração 0004.
### Etapa 03
1. `virtusgov/ingestion/http.py`: allowlist/HTTPS em toda requisição e redirect, política de retry, limite de bytes, circuit breaker.
2. `virtusgov/ingestion/core.py`: `upsert_record` (FOR UPDATE da versão corrente, hash canônico), checkpoints.
3. `virtusgov/ingestion/ibge.py`: validação Pydantic do contrato, consistência UF × código, progresso por UF.
4. Migração 0003: grants de `virtus_ingestion` (escrita só em public_data/ingestion), CHECK `sources_active_requires_contract`.
### Etapa 01
1. `infra/postgres/roles.sql`: atributos dos papéis, GRANT CONNECT/CREATE, BYPASSRLS só no backup.
2. `migrations/env.py`: `SET ROLE virtus_owner` em sessão antes das transações por migração.
3. `virtusgov/queue/jobs.py`: corrida em `claim` (CTE + SKIP LOCKED), fencing em `complete/fail`, `reap_expired`.
4. Migração 0001: grants mínimos por papel; trigger append-only em `audit.events`.

## Testes
Ver `RELATORIO-TESTES.md`: suíte Python completa executada em PostgreSQL 17.12 real (0 testes pulados).

## Problemas conhecidos
- Peer warnings ESLint 10 × plugins (E01-2).
- MFA sem códigos de recuperação (P11); e-mail síncrono (P13); limpeza de rate limit/sessões pendente (P12).
