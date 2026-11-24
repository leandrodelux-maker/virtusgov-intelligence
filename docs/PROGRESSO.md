# Progresso do desenvolvimento
Diário de execução para retomada após interrupções. Mais recente primeiro.

## 24/11/2026 — Etapa 16 (finalização) — branch `etapa-16`
- **Seção 3:** P11, P12, P13, P16, P17, P18, P21, P24, P28, P31, P35, P36 e P37 resolvidas; P14 já existia.
- **Seção 2:**
  - integrações reais sem chave: download oficial de emendas da CGU e Transferegov;
  - SMTP validado contra servidor real local e WAHA contra instância real local;
  - adaptadores OpenAI e Gemini.
- **P4:** a emenda piloto agora tem dados reais. O plano de trabalho não é público (FNS / InvestSUS).
- **Por decisão do usuário, ficam como etapas finais:** P2, P32 e o backup externo.
- Evidência em `docs/evidencias/2026-11-24-etapa-16.md`.

## 24/11/2026 — Kit concluído (00–15) — relatório final
- Telas de 08–11, 13 (`fe1cda4`) e 12, 14 (`fac9a39`) feitas por subagentes, revisadas e validadas: E2E real final 409 testes, 347 aprovados, 62 pulados por desenho, 0 falhas (produção + CSP).
- Relatório final com as 16 seções: `docs/RELATORIO-FINAL.md`. Projeto NÃO operacional em produção até os bloqueantes do checklist.

## 24/11/2026 — Etapa 15 (operação) concluída — aguardando revisão Codex
- Compose de produção endurecido (digest, healthchecks reais, somente leitura, cap_drop, ajuste do PostgreSQL, domínio Coolify); overlay e imagem de backup.
- Scripts `backup.sh`/`restore.sh` (criptografia obrigatória, verificação completa) com ensaio real aprovado; `smoke.sh`.
- CI ampliado (compose, shellcheck, 3 imagens, Trivy); workflow de deploy manual com aprovação e acionamento do Coolify pela API oficial.
- Runbooks (deploy/rollback, backup/restauração, monitoramento, incidentes/segredos), checklist de segurança, guia de deploy, proxy.
- API: log de acesso com duração, métricas `/admin/operacao`, heartbeat do worker; web: CSP e HSTS.

## 24/11/2026 — Etapa 14 (backend) concluída
- Migração 0014: planos e limites (triggers), plano por organização com histórico, faturas manuais, marca, solicitações de acesso, publicações com aprovação e portal público, encerramento com retenção.
- API: `/admin/{planos,organizacoes/*/plano|status|faturas|assinatura|encerramento,solicitacoes,faturas}`, `/organizacao/{assinatura,faturas,marca,marca/logo,implantacao,exportacao,encerramento}`, `/publicacoes`, `/publico/{slug}`, `/onboarding/solicitacoes`.
- Requer revisão independente (Gemini) — REVISOES.md. Telas pendentes (P27).

## 24/11/2026 — Etapa 12 (backend) concluída
- Migração 0013: política e orçamento por organização, trechos indexados (texto por página, `tsvector`), situação de indexação, perguntas com custo e revisão.
- Assistente: verificações determinísticas (emenda, pagamentos, plano, elegibilidade, autorização), recuperação textual, modo extrativo padrão; provedor Anthropic (SDK oficial) opcional com JSON Schema, citações validadas e bloqueio de autorização.
- Indexação automática no envio de versão do dossiê + `POST /ia/indexar` para pendentes.
- Requer revisão independente (Codex) antes de produção (REVISOES.md). Telas pendentes (P26).

## 24/11/2026 — Etapa 13 (backend) concluída
- Migração 0012: eventos verificáveis, assinaturas opt-in com RLS, outbox com lease/fencing, relatórios; funções do worker no schema `ingestion`.
- Worker: job `alertas.processar` a cada 10 min (detectar → gerar → despachar). E-mail via backends existentes; WAHA opcional e desligado.
- API: `/alertas/{tipos,eventos,assinaturas,entregas,descadastrar}` e `/relatorios/alertas(.csv)`.
- Compose de produção: ambiente comum API/worker (SESSION_SECRET igual nos dois; corrige também a ausência de SESSION_SECRET/MFA_ENCRYPTION_KEY na API).
- Telas pendentes (P22).

## 24/11/2026 — Etapas 06 e 07 concluídas (telas)
- Subagente implementou `/dossies`, `/dossies/[id]` (abas documentos, plano, elegibilidade, execução, relatório), `/convenios`, `/convenios/[id]` e testes E2E; revisado.
- E2E real encontrou defeito de armazenamento (E06-3): corrigido, com volume de documentos nos compose e verificação na prontidão. Resultado final: 82 aprovados, 0 falhas.
- Banco dev atualizado até a migração 0011.
- Ordem: a etapa 13 (pré-requisitos 02 e 03) foi iniciada antes da 12, enquanto as telas da 06 estavam em andamento; a 12 vem a seguir.

## 24/11/2026 — Etapa 05 concluída
- Subagente implementou shell, visão geral, radar, detalhe, municípios e central de integrações + Playwright/axe; revisado.
- E2E real (Next + API + PostgreSQL): 42/42 (+1 pulado por desenho). Defeito real corrigido: variável vazia no `.env` derrubava a API.
- Admin dev vinculado à organização piloto (FMS Moiporá, CNPJ 11804208000180, IBGE 5213400) no banco dev.
- Já implementados (não commitados nesta etapa): backend das etapas 06 (dossiês) e 07 (convênios).

## 24/11/2026 — Etapa 04 concluída (integração real pendente de chave)
- Migração 0004 (emendas, documentos financeiros, vínculos N:N, documentos relacionados).
- Conector CGU com parsers estritos e DTOs do OpenAPI oficial; handler de job (chave via ambiente).
- API `/emendas`, `/emendas/{id}`, `/documentos-financeiros/{codigo}` — piloto como pagamento, nunca saldo.
- 165 testes aprovados. CGU segue desativada até chave nova (P2) e confirmação de formatos (P15).

## 24/11/2026 — Etapa 03 concluída
- Migração 0003 (catálogo de 12 fontes, registros brutos versionados, UFs/municípios/beneficiários, execuções, checkpoints).
- Cliente HTTP resiliente; conector IBGE; worker com JobContext/heartbeat; API `/municipios` e `/integracoes`.
- **IBGE validado com a fonte real**: banco dev com 27 UFs e 5.571 municípios; idempotente.
- Contrato CGU documentado a partir do OpenAPI oficial (etapa 04 adiantada na pesquisa).

## 24/11/2026 — Etapa 02 concluída
- Backend: migração 0002 (identidade, RLS FORCE, funções DEFINER), Argon2id, sessões, CSRF, rate limit, MFA TOTP, convites, membros, auditoria, buscas salvas, administração da plataforma, CLI `criar_admin`.
- Frontend (subagente, revisado): telas de autenticação + painel mínimo; verificado por lint/typecheck/build e **E2E real 13/13** (Next + API + PostgreSQL).
- Admin dev `admin.dev@virtusgov.local` (senha em `%LOCALAPPDATA%irtusgov-tools\dev-admin.txt`); organização piloto "Fundo Municipal de Saúde de Moiporá" criada no banco dev.
- Revisão independente Codex pendente (REVISOES.md).

## 24/11/2026 — Etapa 01 concluída
- Usuário autorizou PostgreSQL portátil e decidiu seguir sem Docker neste computador (publicação em outro ambiente).
- `scripts/postgres-portatil.ps1`: clusters `dev` (54317) e `teste` (54318), só loopback, scram-sha-256.
- `.env` local gerado (senhas aleatórias, não versionado); `.env.test.local` para os testes.
- 12 testes `db` aprovados em PG 17.12 real; bootstrap real com `psql` + `alembic` CLI; fumaça API/worker.
- Defeito corrigido (TDD): worker sem handlers reivindicava qualquer job.

## 24/11/2026 — Etapa 01 (branch `etapa-01`)
- Ambiente: Python 3.14.10 instalado via uv; pnpm 12.23.0 (npm global do usuário); Node 24.21 local.
- **Bloqueio B1**: Docker Desktop não inicia (`LxssManager` desativado, sem admin). Download dos binários
  portáteis do PostgreSQL 17.12 realizado, mas a execução foi negada pela política de permissões — não
  contornado. Ver PENDENCIAS.md.
- Implementado: API FastAPI (saúde, erros RFC 9457, request-id, logs redigidos), config via ambiente,
  engine com pool 5, Alembic (migrator → owner), migração 0001 (schemas, fila, dead letters, schedules,
  auditoria append-only, grants), `roles.sql` + init do container, fila com SKIP LOCKED/lease/fencing/
  backoff/dead letter, scheduler com advisory lock, worker com encerramento gracioso, export OpenAPI
  determinístico + cliente TS, web Next 16.4 com tokens e status real da API, Dockerfiles, compose dev/prod, CI.
- Verificações: ver RELATORIO-TESTES.md (22 unitários aprovados; 12 `db` não executados).
- Próximo: resolver B1 → executar testes `db` → concluir 01 → etapa 02.

## 24/11/2026 — Etapa 00
- ADR 0001, roadmap, contratos, evidências. Commit `5871121` em `main`.
