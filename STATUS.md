# Estado do projeto
**Atualizado:** 24/11/2026 · **Etapa atual:** 16 (finalização) concluída localmente; etapas finais P2, P32 e backup externo por último, a pedido do usuário · **Branch:** histórico linear `etapa-00` → … → `etapa-15` → `etapa-16` (atual; `main` = etapa 00; sem remote, B2)

## Resumo
- **Concluídas:**
  - 00–16, com as ressalvas da tabela: chave CGU (P2), provedor de IA real (P25) e envio real pelo WAHA (P19);
  - a 15 e a 16 validadas localmente e em Docker.
- **Nenhum deploy feito.**
  - Preparado o caminho simplificado para um Coolify que já tem PostgreSQL 17, sem subir banco: `compose.coolify.yaml`, seção nova no `docs/GUIA-DEPLOY.md`.
  - Simulado localmente: smoke aprovado, zero segredos em logs e isolamento do banco de outro projeto confirmado (`docs/evidencias/2026-11-24-coolify-banco-existente.md`).
  - Corrigidos no caminho:
    - senhas dos papéis impressas nos logs pelo `roles.sql`;
    - build da web quebrado em clone limpo;
    - chaves OpenAI/Gemini ausentes no `compose.prod.yaml`;
    - erros de shellcheck que reprovariam o CI.
  - Branch `coolify-banco-existente`, a partir da `etapa-16`.
- **Revisões independentes:**
  - Gemini: relatório recebido em 24/11/2026 (`docs/revisoes/relatorio-gemini-2026-11-24.md`, REV-01 a REV-23). Foi **validado e integrado** na branch `revisao-gemini-2026-11-24` (`docs/revisoes/integracao-gemini-2026-11-24.md`):
    - 20 confirmadas, 2 com ajuste e 1 recusada em parte;
    - Playwright: 533 testes, 436 aprovados, 97 pulados, 0 falhas;
    - falta o merge na `etapa-16`.
  - **Redesign Master de Frontend (`redesign-virtusgov`, 24/11/2026):** reformulação visual completa em `apps/web` (nova identidade geométrica **Prisma Meridiano**, tipografia auto-hospedada `Plus Jakarta Sans` + `Inter` + `JetBrains Mono`, Design System v2.0 + vitrine `/design-system`, redesign de autenticação, shell, painel executivo em 3 níveis, gráficos ECharts e módulos operacionais) sem alterar `apps/api`, `packages/contracts` nem banco/auth.
    - Evidência: `docs/DESIGN-AUDIT.md`, `docs/BRAND-GUIDELINES.md`, `docs/DESIGN-SYSTEM.md`, `docs/UI-UX-REDESIGN.md`, `docs/VISUAL-QA.md`, `docs/ACCESSIBILITY.md`, `docs/REDESIGN-CHANGELOG.md` e capturas antes/depois em `docs/capturas/redesign/`.
    - Verificação executada: `pnpm --filter web lint` (0 avisos), `pnpm --filter web typecheck`, `pnpm --filter web build`, `axe-core` WCAG 2.2 AA (0 violações graves em claro/escuro e 0 estouro horizontal em 1440/768/390 px), suíte Playwright simulada/sem credenciais (295 aprovados na rodada completa + 11/11 aprovados após correção dos 2 casos de borda em `fiscal.spec.ts` e `transferencias-especiais.spec.ts`; blocos `(API real)` não executados por ausência de credenciais locais).
    - Pendente: aprovação humana, reexecução dos blocos Playwright `(API real)` com ambiente/credenciais locais e merge na `etapa-16`.
  - Codex: pendente.
- **Revisão final:** opções salvas em `docs/REVISAO-FINAL.md`, nada executado:
  - O1–O6 (plano original × sistema entregue);
  - revisão do Gemini.

  Atenção: "Concluída" na tabela abaixo significa código e testes prontos. Vários módulos ainda não operam com dados reais (convênios, sanções e documentos de despesa dependem da chave CGU), e o painel não mostra os dados reais já carregados (P39).
- **Parcialmente concluídas:** nenhuma.
- **Bloqueios:** B2 — sem remote/push (CI não roda). B1 resolvido para dev/testes com PostgreSQL 17.12 portátil autorizado pelo usuário.
- **Integrações validadas com fonte real:**
  - IBGE Localidades;
  - PNCP;
  - SICONFI;
  - **download oficial de emendas da CGU** (sem chave; GO: 5.634 emendas e 21.792 repasses);
  - **Transferegov, transferências especiais** (GO: 2.290 planos).

  Ainda pendentes:
  - CGU API: aguarda a chave nova (P2, etapa final);
  - SMTP e WAHA: validados contra servidores reais locais;
  - IA (Anthropic, OpenAI, Gemini): aguarda chave (P25).
- **Próxima ação exata:**
  - revisão final com o usuário (`docs/REVISAO-FINAL.md`): decidir as opções O1–O6 e o merge da revisão do Gemini;
  - depois, as **etapas finais**, nesta ordem:
    1. P2: chave CGU nova;
    2. P32: staging no Coolify com HTTPS (com banco existente: `compose.coolify.yaml`; requer o repositório no GitHub, B2);
    3. cópia de backup fora da VPS.

## Retomada (atualizado em 24/11/2026, após o reinício)
- **Concluído nesta retomada:** Docker Desktop 29.9.2 em funcionamento; P10 validado em contêiner (ver `docs/evidencias/2026-11-24-etapa-15-docker.md`); defeito do worker sem internet corrigido; imagens endurecidas (Trivy sem HIGH/CRITICAL corrigíveis).
- **Bancos portáteis:** `scripts/postgres-portatil.ps1 -Acao iniciar|parar -Perfil dev|teste` (o `iniciar` prende a saída do terminal; rode em segundo plano).
- **Imagens locais:** `virtusgov-{api,web,backup}:verificacao`. Stack de verificação (`virtusgov-verificacao`) removido após a validação, com seus volumes sintéticos.
- **Aguardando o usuário:** relatórios das revisões (`docs/revisoes/`), autorização para staging no Coolify (P32), chave CGU (P2), LGPD (P6), remote no GitHub (B2).

Documentos de continuidade: `docs/PROGRESSO.md`, `docs/RELATORIO-TESTES.md`, `docs/PENDENCIAS.md`, `docs/DECISOES-ARQUITETURA.md`, `docs/SEGURANCA.md`, `docs/GUIA-DEPLOY.md`, `docs/HANDOFF-CODEX.md`, `docs/HANDOFF-GEMINI.md`.

Status permitidos: Pendente | Em andamento | Parcialmente concluída | Concluída | Bloqueada | Aguardando revisão. Uma etapa só é "Concluída" com evidência real (commit, comandos e resultados). Cada prompt verifica aqui seus pré-requisitos antes de implementar.

| Etapa | Prompt | Depende de | Status | Branch/commit | Revisão (REVISOES.md) | Evidência |
|---|---|---|---|---|---|---|
| 00 | prompts/00-inicio.md | — | Concluída | branch `etapa-00` (commit inicial do repositório) | — | docs/adr/0001-arquitetura.md, docs/roadmap.md, docs/contratos/0001-convencoes-api.md, docs/evidencias/2026-11-24-etapa-00.md |
| 01 | prompts/01-fundacao.md | 00 | Concluída (imagens/compose no ambiente de publicação — P10) | branch `etapa-01` | — | docs/RELATORIO-TESTES.md: 35 testes (23 unitários + 12 `db` em PG 17.12 real), bootstrap real, fumaça API/worker |
| 02 | prompts/02-seguranca.md | 01 | Concluída (aguardando revisão Codex) | branch `etapa-02` | Codex — encaminhada 24/11 | docs/RELATORIO-TESTES.md: 97 testes Python em PG real (RLS A/B, pool, CSRF, MFA, convites) + E2E real 13/13 |
| 03 | prompts/03-dados.md | 02 | Concluída | branch `etapa-03` | — | docs/RELATORIO-TESTES.md: 121 testes + externo IBGE real + sincronização nacional real |
| 04 | prompts/04-emendas.md | 03 | Concluída (CGU real pendente — P2; revisão Codex pendente) | branch `etapa-04` | Codex — encaminhada 24/11 | 165 testes; critério do piloto (pagamento ≠ saldo) aprovado com fixture rotulada |
| 05 | prompts/05-interface.md | 04 | Concluída (revisão Gemini pendente) | branch `etapa-05` | Gemini — encaminhada 24/11 | Playwright E2E real 42/42 (+1 pulado por desenho); axe sem violações graves |
| 06 | prompts/06-dossie.md | 05 | Concluída (revisões Codex/Gemini pendentes; conteúdo real do plano 71100002 pendente — P4) | branch `etapa-06` | Codex, Gemini — encaminhadas 24/11 | testes de API do dossiê + **Playwright E2E real 82 aprovados/0 falhas** (upload real de PDF, elegibilidade com evidência, ressalvas); defeito real de armazenamento corrigido (E06-3) |
| 07 | prompts/07-transferencias.md | 04, 06 | Concluída (CGU real pendente — P2; Transferegov não verificado) | branch `etapa-06` | — | `test_convenios.py`; telas `/convenios` validadas no E2E real (lista vazia explicada pelo status real da CGU) |
| 08 | prompts/08-compras.md | 03, 05 | Concluída (revisão Gemini pendente) | branch `etapa-06` (backend), `etapa-15` (telas) | Gemini — encaminhada 24/11 | `test_pncp_precos.py`, externo PNCP, sincronização real; telas `/compras` com E2E real |
| 09 | prompts/09-compliance.md | 04 | Concluída (CGU real pendente — P2; revisão Codex pendente) | branch `etapa-06` (backend), `etapa-15` (telas) | Codex — encaminhada 24/11 | `test_sancoes.py`, `test_cnpj.py`; tela `/fornecedores` com E2E real (409 real da CGU inativa) |
| 10 | prompts/10-fiscal.md | 03 | Concluída | branch `etapa-06` (backend), `etapa-15` (telas) | — | `test_siconfi.py`, externo, sincronização real; tela `/fiscal` com E2E real comparando a tela ao JSON da API |
| 11 | prompts/11-estadual.md | 03, 06 | Concluída (fontes estaduais sem API verificada ficam em importação autorizada) | branch `etapa-06` (backend), `etapa-15` (telas) | — | `test_importacao.py`, `test_api_importacoes.py`; telas `/integracoes/importacoes` com E2E real |
| 12 | prompts/12-ia.md | 06 | Concluída (provedor real não validado — sem chave/autorização de custo, P25; modo extrativo validado) | branch `etapa-12` (backend), `etapa-15` (telas) | Codex — **encaminhada 24/11** (`docs/revisoes/PEDIDO-CODEX.md`) | `test_ia.py` (8), `test_ia_unidades.py` (24); tela `/assistente` com E2E real (pergunta real em modo extrativo, revisão, restauração da configuração) |
| 13 | prompts/13-alertas.md | 02, 03 | Concluída (WAHA só documentado — P19; SMTP real — P20) | branch `etapa-13` (backend), `etapa-15` (telas) | — | `test_alertas.py` (10), `test_alertas_canais.py` (7); ciclo real no banco dev; telas `/alertas`, `/relatorios`, `/alertas/descadastrar` com E2E real |
| 14 | prompts/14-saas.md | 02, 05 | Concluída (ações de impacto validadas só em PG real via testes de API e em E2E simulado) | branch `etapa-14` (backend), `etapa-15` (telas) | Gemini — **encaminhada 24/11** (`docs/revisoes/PEDIDO-GEMINI.md`) | `test_saas.py` (7); telas `/configuracoes`, `/configuracoes/publicacoes`, `/administracao`, `/portal/[slug]`, `/solicitar-acesso` com E2E real somente leitura |
| 16 | pedido do usuário (24/11/2026): finalização | 00–15 | Concluída localmente.<br>• Seção 3 (P11–P13, P16–P18, P21, P24, P28, P31, P35–P37) e integrações da seção 2.<br>• P4 verificado: dados reais; o plano de trabalho não é público.<br>• P2, P32 e o backup externo ficaram como etapas finais. | branch `etapa-16` | Codex e Gemini (adendos) | `docs/evidencias/2026-11-24-etapa-16.md`.<br>• Python: 338 aprovados / 5 pulados (externos).<br>• Playwright real: 517 testes, 427 aprovados, 90 pulados, 0 falhas.<br>• Docker: banco sem gosu, ClamAV/EICAR, backup e restauração verificados. |
| 15 | prompts/15-deploy.md | 00–06 (MVP) | Concluída localmente, **inclusive em Docker** (P10 resolvido: imagens, stack de produção saudável, smoke, backup/restauração em contêiner, Trivy); staging no Coolify pendente (P32); **nenhum deploy feito** | branch `etapa-15` | Codex — encaminhada 24/11 | `docs/evidencias/2026-11-24-etapa-15-operacao.md`, `…-docker.md`; `test_operacao.py`; `docs/CHECKLIST-SEGURANCA.md` |

## Etapa 00 — registro (24/11/2026)
**Arquivos criados:** `docs/adr/0001-arquitetura.md`, `docs/roadmap.md`, `docs/contratos/0001-convencoes-api.md`, `docs/evidencias/2026-11-24-etapa-00.md`. **Alterado:** `STATUS.md`.

**Comandos executados (somente leitura):** `git status` (resultado: não é repositório); `node/npm/corepack/python/uv/docker/gh --version`; `npm view <pacote> version` para os pacotes do front; consultas JSON a pypi.org, endoflife.date, hub.docker.com, nodejs.org e github.com/nodejs/Release; `curl` só de status HTTP nas URLs de FONTES.md; `grep -i supabase` nos documentos. Nenhuma instalação, build, container, migração ou chave de API.

**Resultados:** versões confirmadas e registradas na evidência. Nenhuma dependência Supabase. Referências internas e dependências entre etapas consistentes. IBGE docs (403) e download-de-dados da CGU (405) recusaram a requisição automatizada; conferir no navegador.

**Não aplicável nesta etapa:** lint, typecheck, testes e build (não há código).

## Etapa 01 — registro (24/11/2026)
**Funcionalidades implementadas:** API FastAPI (`/api/v1/saude/vivo`, `/api/v1/saude/pronto`), erros RFC 9457 em PT-BR, `X-Request-Id`, logs JSON redigidos, configuração por ambiente (`SecretStr`), engine psycopg com pool 5; Alembic como `virtus_migrator` → `SET ROLE virtus_owner`; migração 0001 (schemas core/public_data/workspace/ingestion/audit, `ingestion.jobs`, `dead_letters`, `schedules`, `audit.events` append-only com trigger, grants mínimos); `infra/postgres/roles.sql` (5 papéis) + init do container; fila PostgreSQL (SKIP LOCKED, lease, fencing, dedupe, backoff com jitter, dead letter, reaper); scheduler com advisory lock; worker com SIGTERM; export OpenAPI determinístico → `packages/contracts` (tipos + cliente openapi-fetch); web Next.js 16.4 (tokens de design, PT-BR, status real da API, cabeçalhos de segurança, standalone); Dockerfiles não-root; `compose.yaml` (dev) e `compose.prod.yaml` (sem portas do banco, rede interna, limites de memória, logs rotacionados); CI com Actions fixadas por SHA.

**Testes executados:** ruff, ruff format, mypy strict, 35 testes (23 unitários + **12 de banco em PostgreSQL 17.12 real**, 0 pulados), bootstrap real (`psql` + `alembic` CLI), fumaça da API (runtime) e do worker (ingestion), `pnpm lint`/`typecheck`/`build`, contrato TS, `docker compose config`, pip-audit e pnpm audit: **todos aprovados**. Defeito encontrado e corrigido no teste de fumaça: worker sem handlers consumia a fila (E01-12). **Não executados:** build de imagens e `compose up` (sem Docker neste computador — P10), CI remota (B2).

**Ambiente:** Python 3.14.10 instalado via uv (isolado); pnpm 12.23.0 instalado no escopo do usuário; Node 24.21 local mantido (E01-1). Emendas ao ADR em `docs/DECISOES-ARQUITETURA.md` (E01-1 a E01-10).

## Decisões (detalhe no ADR 0001)
- PostgreSQL 17.12 (`postgres:17.12-trixie`, digest fixado em produção); sem Supabase, Redis, pgvector nem PgBouncer.
- Python 3.14 + uv; FastAPI 0.165, SQLAlchemy 2.1, Alembic 1.20, psycopg 3.3, Argon2id.
- Node 26 LTS + pnpm; Next.js 16.4, React 19.3, **TypeScript 6.0** (o 7.0 é incompatível com o typescript-eslint atual), Tailwind 4.3, shadcn/ui.
- Um projeto Python em `apps/api`; o worker usa a mesma imagem (`python -m virtusgov.worker`).
- Cinco papéis de banco; RLS FORCE com `set_config(..., true)` por transação; FKs compostas; falha fechada sem contexto.
- Sessões opacas com hash SHA-256, cookie `__Host-`, CSRF sincronizado e MFA admin antes de produção.
- Contrato OpenAPI versionado em `packages/contracts`; erros RFC 9457; dinheiro como string decimal; paginação por cursor.
- Fila e scheduler no PostgreSQL (SKIP LOCKED + advisory lock).

## Riscos
| ID | Risco | Mitigação |
|---|---|---|
| R1 | PostgreSQL 17 encerra suporte em 08/11/2029 (18 e 19 já disponíveis) | ADR de upgrade de major antes de 2029 |
| R2 | Erro de RLS ou de contexto no pool vaza dados entre tenants | testes com papel runtime real, falha fechada, revisão Codex na etapa 02 |
| R3 | Contratos de API governamental mudam ou são diferentes do documentado | contrato datado em `docs/integrations/`, testes com fixture e monitoramento de freshness |
| R4 | Limites e bloqueios das fontes (403/405 observados para clientes automatizados) | rate limit conservador, respeito a Retry-After, CSV oficial para cargas amplas, sem contorno |
| R5 | Memória da VPS compartilhada | poucos processos, pools pequenos, medição em staging antes de ajustar |
| R6 | Divergência de versão local (Node 24, Python 3.13) em relação ao ADR | desenvolvimento via containers ou atualização local (P3) |
| R7 | Chave CGU antiga comprometida | revogar e emitir nova antes da etapa 04 (P2) |
| R8 | Interpretação jurídica (elegibilidade de despesa) confundida com dado | matriz de elegibilidade com revisor humano; IA nunca autoriza |

## Pendências
| ID | Pendência | Responsável | Bloqueia |
|---|---|---|---|
| P1 | ~~`git init` e commit da etapa 00 na branch `etapa-00`~~ resolvido em 24/11/2026. Falta criar o repositório privado no GitHub e configurar o remote (push só com autorização) | usuário | push/CI remota |
| P2 | Revogar a chave CGU antiga e emitir uma nova, guardada fora do Git | usuário | 04 (integração real) |
| P3 | ~~Python 3.14~~ instalado via uv; Node 24 local mantido, Node 26 nos contêineres (E01-1) — resolvido | — | — |
| B1 | ~~Docker/WSL indisponível~~ — contornado com PostgreSQL portátil autorizado; imagens/compose → P10 | — | — |
| P4 | Plano de trabalho da emenda 71100002 (caso piloto) não fornecido | gestor | 06 (conteúdo real) |
| ~~P5~~ | ~~Biblioteca de TOTP~~ — resolvido: `cryptography` (E02-1) | — | — |
| P6 | Encarregado (DPO), política de privacidade e termos, RIPD do piloto | usuário/jurídico | produção |
| P7 | Tipografia final e tokens de design | etapa 05 | 05 |
| P8 | Domínio, SMTP e projeto Coolify de staging | usuário | 02 (SMTP), 15 |

## Próximo passo
Ver "Próxima ação exata" no topo.

Atualizar após cada etapa: commit, comandos executados, resultado, migrações, decisões, limitações, próximas ações.
