# Estado do projeto
**Atualizado:** 24/11/2026 · **Etapa atual:** kit concluído (00–15) — aguardando revisões e itens de produção · **Branch:** histórico linear `etapa-00` → … → `etapa-12` → `etapa-13` → `etapa-14` → `etapa-15` (atual; `main` = etapa 00; sem remote — B2)

## Resumo
- **Concluídas:** 00–14 (com as ressalvas da tabela: CGU real — P2; provedor de IA real — P25; WAHA — P19) e 15 no escopo local (publicação pendente — P10/P32). **Nenhum deploy feito.** Revisões independentes Codex/Gemini pendentes conforme a tabela.
- **Parcialmente concluídas:** nenhuma.
- **Bloqueios:** B2 — sem remote/push (CI não roda). B1 resolvido para dev/testes com PostgreSQL 17.12 portátil autorizado pelo usuário.
- **Integrações validadas com fonte real:** IBGE Localidades (5.571 municípios), PNCP (contratações e itens), SICONFI (RREO). CGU: contrato documental validado, integração real pendente de chave (P2).
- **Próxima ação exata:** aguardar os relatórios das revisões encaminhadas (`docs/revisoes/PEDIDO-CODEX.md`, `PEDIDO-GEMINI.md`) e integrá-los; com o Docker disponível, validar build das imagens, `compose up`, smoke test e restauração em contêiner (P10/P32).

## Retomada (salvo em 24/11/2026, antes de reiniciar o computador)
- **Git:** branch `etapa-15`, HEAD `d756ac0`, árvore limpa, sem remote (B2). Nada a commitar.
- **Bancos:** PostgreSQL 17.12 portátil desligado de forma limpa (dev 54317 e teste 54318). Para religar:
  `powershell -File scripts/postgres-portatil.ps1 -Acao iniciar -Perfil dev` (e `-Perfil teste` para rodar os testes).
- **Servidores:** nenhum em execução (portas 3000/8000/3100/8100 livres).
- **Scripts auxiliares** (API simulada, capturas): preservados fora do repositório em `%LOCALAPPDATA%\virtusgov-tools\scratch-preservado`.
- **Aguardando o usuário:**
  1. Relatórios das revisões encaminhadas (`docs/revisoes/PEDIDO-CODEX.md` e `PEDIDO-GEMINI.md`); integrar quando chegarem.
  2. Docker: cliente 29.9.2 instalado, mas o Docker Desktop não iniciava. Exige WSL 2 ou Plataforma de Máquina Virtual habilitados, `wsl --update` e reinício.
  3. Decidir se cria uma organização sintética de revisão para o Gemini (etapas 05/06).
- **Primeira ação ao voltar:**
  1. `docker version`. Se o servidor responder, validar P10/P32: build das 3 imagens, `compose.prod.yaml` com `.env` de teste, smoke test nos contêineres, backup/restauração com a imagem de backup e Trivy local, se possível.
  2. Religar os bancos portáteis.
  3. Rodar `uv run pytest` para confirmar o estado (esperado: 297 aprovados, 3 pulados).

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
| 15 | prompts/15-deploy.md | 00–06 (MVP) | Concluída no escopo local (artefatos + restauração comprovada em ambiente descartável); build/compose/smoke no ambiente de publicação pendentes (P10, P32); **nenhum deploy feito** | branch `etapa-15` | Codex — **encaminhada 24/11** (`docs/revisoes/PEDIDO-CODEX.md`) | `docs/evidencias/2026-11-24-etapa-15-operacao.md`; `test_operacao.py`; checklist `docs/CHECKLIST-SEGURANCA.md` |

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
