# Handoff para auditoria Codex
Atualizado em 24/11/2026, ao fim da etapa 15. **Revisões Codex obrigatórias pendentes:** etapas 02, 04, 06, 09, 12 e 15 (REVISOES.md). Commits por etapa em `git log` (branches `etapa-00` … `etapa-15`, lineares).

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
### Etapa 15 (operação)
1. `compose.prod.yaml`: rede interna, ausência de portas do banco, `read_only`/`cap_drop`/`no-new-privileges`, healthchecks, digest; `compose.backup.yaml` e `infra/docker/backup.Dockerfile`.
2. `scripts/backup.sh` / `scripts/restore.sh`: criptografia obrigatória, `set -euo pipefail`, restauração que nunca sobrescreve, verificação de contagens e hashes (ensaio em `docs/evidencias/2026-11-24-etapa-15-operacao.md`).
3. `.github/workflows/deploy.yml`: só `workflow_dispatch` + Environment com aprovação; segredos do Coolify; Actions por SHA.
4. `api/middleware.py` (log de acesso: rota anonimizada, sem query) e migração 0015 (`core.metricas_operacao`, só contagens, só admin da plataforma).
### Etapa 14 (SaaS)
1. Migração 0014: trigger `core.verificar_limite_plano` (bloqueio FOR UPDATE do plano, SQLSTATE VG001), funções do portal (`portal_publicar` com quatro olhos, cópia para `public_data`), `portal_organizacao`/`registrar_solicitacao` (contexto anônimo), encerramento sem exclusão; política `events_insert` ampliada para admin da plataforma.
2. `routes/saas.py`: `_projecao_dossie` (lista branca), exportação ZIP (só RLS da organização), upload de logo, decisão de onboarding (cria organização + convite).
### Etapa 13 (alertas)
1. Migração 0012: `ingestion.alertas_gerar/reservar/concluir` (SECURITY DEFINER, worker sem acesso a `workspace`), lease + fencing, marca d'água + advisory lock, resumos por fuso, descadastro por hash de token.
2. `alertas/deteccao.py` (só fontes ativas; chave por versão do registro) e `alertas/envio.py` (pelo menos uma vez; Message-ID determinístico).
### Etapa 12 (IA)
1. `ia/assistente.py`: verificações determinísticas, montagem do prompt (escape de documentos), `_validar` (fonte existente + trecho literal; bloqueio de autorização).
2. `ia/provedores.py`: host fixo, sem ferramentas, `fallbacks` só em modelos compatíveis; `ia/precos.py` e o teto de custo; `ia/seguranca.py` (heurísticas — não são a única barreira).
3. Migração 0013: RLS de `ai_requests` (autor/revisores), `workspace.ia_gasto_mes()` restrita à organização do contexto; indexação no upload (`routes/dossies.py`).
### Etapa 09
1. `ingestion/cgu_sancoes.py` e `routes/fornecedores.py`: vínculo só por CNPJ com DV, comprovante sem "nada consta".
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
Ver `RELATORIO-TESTES.md`: **297 testes Python aprovados** em PostgreSQL 17.12 real (3 pulados por desenho: validação externa com `RUN_EXTERNAL=1`); Playwright E2E real nas telas validadas.

Como rodar: `docs/DESENVOLVIMENTO.md` (PostgreSQL portátil, `.env.test.local`, `uv run pytest`).

## Problemas conhecidos
- Lista viva em `PENDENCIAS.md` e `CHECKLIST-SEGURANCA.md` (bloqueantes de produção).
- Peer warnings ESLint 10 × plugins (E01-2).
- MFA sem códigos de recuperação (P11); e-mail síncrono (P13); limpeza de rate limit/sessões pendente (P12).

## Redesign visual de frontend (`redesign-virtusgov`, 24/11/2026)
- **Escopo estrito:** apenas `apps/web`, ativos de marca (`icon.svg`, `favicon.ico`, `apple-icon.png`, `public/icons/*`, `manifest.ts`) e documentação (`docs/`, `STATUS.md`). Nenhuma alteração em `apps/api`, `packages/contracts`, migrações SQL, RLS ou fluxos de sessão/CSRF/MFA.
- **Pontos para conferência:**
  1. `apps/web/src/app/layout.tsx` e `globals.css`: fontes `Plus Jakarta Sans`, `Inter` e `JetBrains Mono` carregadas exclusivamente via `next/font/google` (auto-hospedadas em `'self'`, sem relaxar a CSP — verificado por `e2e/seguranca-cabecalhos.spec.ts`).
  2. `apps/web/src/app/(app)/design-system/page.tsx`: vitrine técnica restrita a `NODE_ENV === "development"` ou `sessao.usuario.admin_plataforma === true`; sem exposição de dados reais ou de outros tenants.
  3. `apps/web/src/components/painel/visao-geral.tsx`: painel reorganizado em 3 níveis consumindo apenas `GET /api/v1/visao-geral` e `GET /api/v1/integracoes`, mantendo integralmente a separação de fases, ausência ≠ zero e regiões acessíveis esperadas pela suíte E2E.
  4. Relatórios detalhados em `docs/DESIGN-AUDIT.md`, `docs/BRAND-GUIDELINES.md`, `docs/DESIGN-SYSTEM.md`, `docs/VISUAL-QA.md`, `docs/ACCESSIBILITY.md` e `docs/REDESIGN-CHANGELOG.md`.
