# ADR 0001 — Arquitetura base do VirtusGov Intelligence

- **Status:** Aceita (etapa 00) — revisável por ADR posterior
- **Data:** 24/11/2026
- **Escopo:** decisões estruturais que valem para as etapas 01–15
- **Fontes internas:** CLAUDE.md, ESPECIFICACAO.md, DADOS.md, FONTES.md, OPERACAO.md, REVISOES.md
- **Evidência de versões:** [docs/evidencias/2026-11-24-etapa-00.md](../evidencias/2026-11-24-etapa-00.md)

## 1. Contexto
Plataforma SaaS nacional de inteligência pública, multi-tenant, para prefeituras, fundos, secretarias e câmaras. Piloto em Moiporá-GO (FMS, CNPJ 11804208000180). Requisitos obrigatórios: PostgreSQL 17 nativo, sem Supabase; FastAPI + SQLAlchemy 2 + Alembic; Next.js + TypeScript + Tailwind + shadcn/ui; autenticação própria; LGPD; baixo consumo de CPU/memória; Docker + Coolify; integrações apenas com fontes oficiais validadas; interface 100% PT-BR; visual institucional premium.

O VPS de produção é compartilhado (16 GB, OPERACAO.md). Isso orienta a decisão por poucos processos, sem Redis/Elasticsearch, com fila e agendamento no próprio PostgreSQL.

## 2. Decisões

### D1 — Banco: PostgreSQL 17 oficial, imagem fixada
- Imagem `postgres:17.12-trixie` em dev/staging. Em produção, fixar também por **digest** (`postgres:17.12-trixie@sha256:…`), registrado no deploy. Nunca `latest`.
- PostgreSQL 17 tem fim de suporte em 08/11/2029. Já existem as versões 18 e 19, mas o requisito do projeto é 17. A migração para uma major futura vira ADR própria, com prazo antes do EOL.
- Extensões no MVP: apenas as nativas, quando necessárias (`pg_trgm` opcional, `unaccent` para busca). **Sem pgvector, Redis, MinIO, Elasticsearch ou PgBouncer** no início.
- **Proibido:** Supabase, seus SDKs, PostgREST/GoTrue, `auth.uid()` e convenções `anon`/`authenticated`.

### D2 — Schemas e papéis
- Schemas: `core`, `public_data`, `workspace`, `ingestion`, `audit` (DADOS.md).
- Papéis: `virtus_owner` (dono dos objetos, NOLOGIN), `virtus_migrator` (executa Alembic, membro do owner), `virtus_runtime` (API: DML apenas, sem DDL, sem BYPASSRLS, não proprietário), `virtus_ingestion` (worker: escrita em `public_data`/`ingestion`, leitura mínima), `virtus_backup` (somente leitura para `pg_dump`). O superusuário do container serve apenas para bootstrap.
- Cada papel tem sua URL em `.env` (`MIGRATION_DATABASE_URL`, `DATABASE_URL`, `INGESTION_DATABASE_URL`, `BACKUP_DATABASE_URL`).

### D3 — Multi-tenant com RLS
- Tabelas de `workspace` (e as de `core` que sejam privadas) têm `organization_id NOT NULL`, `ENABLE` + `FORCE ROW LEVEL SECURITY` e policies separadas para SELECT/INSERT/UPDATE/DELETE.
- Contexto por transação: `SELECT set_config('app.organization_id', :org, true)` e `app.user_id`, aplicados **dentro** da transação pela dependência de sessão do FastAPI. A organização só é definida depois de o servidor validar o membership do usuário. O valor enviado pelo cliente é apenas uma escolha, nunca autoridade.
- As policies usam `current_setting('app.organization_id', true)::uuid`. Sem contexto, nenhuma linha é visível (falha fechada).
- FKs compostas `(organization_id, id)` impedem referência entre tenants.
- Dados oficiais (`public_data`) são compartilhados e não têm RLS de tenant. Os vínculos privados ficam em `workspace`.
- Os testes de RLS rodam com o papel `virtus_runtime` real, nunca com superusuário (etapa 02).

### D4 — Backend Python
- **Python 3.14** (3.14.10). O 3.13 já recebe apenas correções de segurança. A 3.14 traz `uuid.uuid7()` na biblioteca padrão, que usaremos para IDs ordenáveis gerados no app (o PG 17 não tem `uuidv7()`).
- Gerenciador **uv** (workspace e lockfile `uv.lock`), com Python gerenciado pelo uv.
- FastAPI 0.165.x, Pydantic 2.14, pydantic-settings, **SQLAlchemy 2.1.x** (série estável de SQLAlchemy 2), Alembic 1.20, psycopg 3.3 (com `psycopg_pool`), Uvicorn. Versões exatas fixadas no lock na etapa 01.
- Senhas com **Argon2id** via `argon2-cffi`. Para MFA TOTP, a biblioteca será escolhida e avaliada na etapa 02 (pendência P5).
- Qualidade: ruff (lint e formatação), mypy, pytest.
- **Estrutura:** um único projeto Python em `apps/api` (pacote `virtusgov`), com módulos `api`, `worker`, `db`, `domain/<módulo>`, `ingestion/<fonte>` e `security`. `apps/worker` não duplica código: contém o README e a configuração de execução, e o worker roda **da mesma imagem** com `python -m virtusgov.worker` (ESPECIFICACAO.md). Não criamos uma biblioteca compartilhada separada (evita abstração prematura).
- SQL apenas parametrizado. Dinheiro em `NUMERIC(18,2)` com `Decimal`, serializado como string decimal no JSON.

### D5 — Frontend
- **Node 26 LTS** (Active LTS desde 28/10/2026, suporte até 30/04/2029). A máquina local tem Node 24.21 e precisa ser atualizada, ou o desenvolvimento web deve rodar no container (pendência P3).
- **pnpm** via Corepack, com `pnpm-lock.yaml` e workspace `apps/web` + `packages/contracts`.
- Next.js 16.4.x (App Router, `output: "standalone"` para imagem pequena), React 19.3, **TypeScript 6.0.x**. O TypeScript 7.0 já é o `latest` no npm, mas o `typescript-eslint` atual exige `typescript <6.1.0`. Reavaliar quando houver suporte.
- Tailwind CSS 4.3, shadcn/ui (CLI 4.x) com componentes copiados para o repositório, TanStack Query 5 e TanStack Table, ECharts 6 (gráficos sempre com tabela alternativa), Zod 4 para formulários.
- Testes: ESLint, `tsc --noEmit` e Playwright (desktop 1440, tablet 768, mobile 360).
- O frontend não acessa o banco nem segredos. Chamadas à API vão por `/api/v1` na mesma origem.

### D6 — Contratos entre front e back
- A fonte da verdade é o **OpenAPI gerado pelo FastAPI**, exportado para `packages/contracts/openapi.json`. O cliente TypeScript é gerado com `openapi-typescript` (+ `openapi-fetch`). A CI falha se o contrato gerado divergir do commitado.
- As convenções estão em [docs/contratos/0001-convencoes-api.md](../contratos/0001-convencoes-api.md).

### D7 — Fila, agendamento e worker
- Tabela `ingestion.jobs` com `SELECT … FOR UPDATE SKIP LOCKED`, lease (`lease_until`), tentativas, `dedupe_key` único parcial, `run_after` com backoff exponencial e jitter, e dead letter em `ingestion.dead_letters`.
- O scheduler roda no processo do worker e usa `pg_try_advisory_lock` para que haja uma única instância ativa.
- A fila de alertas (outbox) segue o mesmo padrão (etapa 13).

### D8 — Autenticação própria
- Sessões opacas: token aleatório de 256 bits enviado ao cliente e somente o **hash SHA-256** salvo em `core.sessions`, com expiração ociosa e absoluta e revogação.
- Cookie `__Host-virtus_session` com `HttpOnly`, `Secure`, `SameSite=Lax` e `Path=/`. CSRF por token sincronizado (vinculado à sessão) no cabeçalho `X-CSRF-Token` em métodos que alteram estado, mais verificação de `Origin`.
- Recuperação de senha por SMTP com token de uso único, expiração curta e resposta sem enumeração de usuários. Rate limit por IP e por conta, armazenado no PostgreSQL.
- MFA (TOTP) obrigatório para administradores antes de produção. Não há cadastro público de administrador; contas entram por convite.

### D9 — Topologia, proxy e baixo consumo
- Serviços: `web` (Next standalone), `api` (Uvicorn, 1–2 workers), `worker` (mesma imagem da API) e `postgres`.
- **Dev:** o Next.js reescreve `/api/v1/*` para `http://api:8000`. **Produção:** o proxy do Coolify roteia o domínio (`/` vai para web, `/api/v1` vai para api), também na mesma origem. A porta 5432 fica só na rede interna.
- Imagens multi-stage `-slim` (Debian trixie), usuário não-root e limites de memória iniciais conforme OPERACAO.md. Pools pequenos (5 conexões por processo). Os valores são medidos em staging antes de qualquer ajuste; não prometemos consumo fixo.
- Arquivos ficam em volume privado montado só no backend, atrás da interface `StorageProvider` (S3 no futuro).

### D10 — Integrações governamentais
- Nenhum conector é codificado sem antes validar o contrato oficial e registrá-lo em `docs/integrations/<fonte>.md`: URL, data, parâmetros, autenticação, paginação, limites, licença e exemplo anonimizado.
- Toda chamada externa sai do backend ou do worker, com timeout, retry só para 429/5xx (respeitando `Retry-After`), sem retry em 401/403, com circuit breaker e lista de hosts permitidos (anti-SSRF).
- Fixtures são rotuladas com a proveniência (ex.: o caso Moiporá vem de "resposta fornecida pelo usuário").
- MCPs disponíveis no ambiente de desenvolvimento (ex.: "Transparência Moiporá") **não** são fonte oficial e não entram no runtime. Servem no máximo para conferência manual, sempre registrada como tal.

### D11 — LGPD e privacidade
- Minimização: o CPF integral de beneficiários sociais não é persistido. Priorizamos agregados e dados de pessoa jurídica.
- Logs estruturados com correlation ID e redação de tokens, senhas, CPF, e-mail e conteúdo de documentos.
- Base legal, retenção e descarte por tipo de dado, direitos do titular (exportação e encerramento, etapa 14) e trilha de auditoria append-only.
- Apenas cookies essenciais no MVP, sem analytics de terceiros.
- A IA (etapa 12) envia ao provedor o mínimo necessário, mediante política institucional aceita pela organização.
- Pendências: nomear o encarregado (DPO), redigir política de privacidade e termos, e fazer o RIPD do piloto (P6).

### D12 — Interface e identidade visual
- Paleta da ESPECIFICACAO.md (navy #0B1424/#1A304C, teal #087E8B, destaque #36D4BD, fundo #F1F5F9), definida como tokens CSS semânticos. Tema claro é o padrão; o escuro é opcional.
- Direção visual: institucional e editorial. Tipografia com personalidade e boa leitura de números (algarismos tabulares), tabelas densas, KPIs com fonte e data visíveis. Nada de gradientes decorativos, cards genéricos ou ilustrações de "template de IA". Fontes self-hosted via `next/font`; a escolha final de tipografia sai na etapa 05 (P7).
- Acessibilidade WCAG 2.2 AA, foco visível, navegação por teclado e alternativa tabular para todo gráfico.
- Todos os textos em PT-BR. Datas e horas em America/Sao_Paulo e valores em BRL com `Intl`.

### D13 — Fluxo de trabalho e qualidade
- Uma branch por etapa (`etapa-XX`) e commits pequenos. Push, deploy e uso de credenciais reais só com autorização explícita.
- A CI (definida na etapa 01) executa: ruff, mypy, pytest com PostgreSQL 17 descartável, `alembic upgrade head` em banco vazio, eslint, tsc, build web, verificação de diff do OpenAPI e scan de dependências e imagens.
- Revisões independentes conforme REVISOES.md (Codex após 02, 04, 06, 09, 12, 15; Gemini após 05 e nos módulos com UI).

## 3. Alternativas descartadas
| Alternativa | Motivo |
|---|---|
| Supabase / PostgREST | Proibido pelo projeto; acoplaria auth e RLS a convenções externas |
| Redis + Celery/RQ | Mais um serviço residente na VPS compartilhada; o volume do piloto não justifica |
| JWT stateless | Revogação difícil; sessões opacas atendem melhor ao requisito de revogação |
| Python 3.13 | Já recebe apenas correções de segurança; sem `uuid7` na stdlib |
| TypeScript 7.0 | Incompatível com o `typescript-eslint` atual |
| Node 24 | Em Maintenance LTS desde 20/10/2026; o 26 é o Active LTS |
| Banco separado por tenant | Custo operacional alto para o piloto; RLS + FKs compostas resolvem o isolamento |

## 4. Consequências
- Alguns papéis de banco e policies exigem disciplina nas migrações. Toda tabela nova em `workspace` precisa de teste de RLS.
- O OpenAPI vira contrato versionado, e mudanças de API passam por diff revisável.
- A operação depende de backup externo testado (etapa 15) antes de qualquer dado real.
