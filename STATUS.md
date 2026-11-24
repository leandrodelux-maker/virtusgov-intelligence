# Estado do projeto
Kit de planejamento v1.1. Etapa 00 (planejamento) concluída em 24/11/2026. Nenhum código de aplicação, conector, teste automatizado ou deploy existe ainda.

Status permitidos: Pendente | Em andamento | Concluída | Bloqueada | Aguardando revisão. Uma etapa só é "Concluída" com evidência real (commit, comandos e resultados). Cada prompt verifica aqui seus pré-requisitos antes de implementar.

| Etapa | Prompt | Depende de | Status | Branch/commit | Revisão (REVISOES.md) | Evidência |
|---|---|---|---|---|---|---|
| 00 | prompts/00-inicio.md | — | Concluída | branch `etapa-00` (commit inicial do repositório) | — | docs/adr/0001-arquitetura.md, docs/roadmap.md, docs/contratos/0001-convencoes-api.md, docs/evidencias/2026-11-24-etapa-00.md |
| 01 | prompts/01-fundacao.md | 00 | Pendente (aguarda P3) | | — | |
| 02 | prompts/02-seguranca.md | 01 | Pendente | | Codex | |
| 03 | prompts/03-dados.md | 02 | Pendente | | — | |
| 04 | prompts/04-emendas.md | 03 | Pendente | | Codex | |
| 05 | prompts/05-interface.md | 04 | Pendente | | Gemini | |
| 06 | prompts/06-dossie.md | 05 | Pendente | | Codex, Gemini | |
| 07 | prompts/07-transferencias.md | 04, 06 | Pendente | | — | |
| 08 | prompts/08-compras.md | 03, 05 | Pendente | | Gemini | |
| 09 | prompts/09-compliance.md | 04 | Pendente | | Codex | |
| 10 | prompts/10-fiscal.md | 03 | Pendente | | — | |
| 11 | prompts/11-estadual.md | 03, 06 | Pendente | | — | |
| 12 | prompts/12-ia.md | 06 | Pendente | | Codex | |
| 13 | prompts/13-alertas.md | 02, 03 | Pendente | | — | |
| 14 | prompts/14-saas.md | 02, 05 | Pendente | | Gemini | |
| 15 | prompts/15-deploy.md | 00–06 (MVP) | Pendente | | Codex | |

## Etapa 00 — registro (24/11/2026)
**Arquivos criados:** `docs/adr/0001-arquitetura.md`, `docs/roadmap.md`, `docs/contratos/0001-convencoes-api.md`, `docs/evidencias/2026-11-24-etapa-00.md`. **Alterado:** `STATUS.md`.

**Comandos executados (somente leitura):** `git status` (resultado: não é repositório); `node/npm/corepack/python/uv/docker/gh --version`; `npm view <pacote> version` para os pacotes do front; consultas JSON a pypi.org, endoflife.date, hub.docker.com, nodejs.org e github.com/nodejs/Release; `curl` só de status HTTP nas URLs de FONTES.md; `grep -i supabase` nos documentos. Nenhuma instalação, build, container, migração ou chave de API.

**Resultados:** versões confirmadas e registradas na evidência. Nenhuma dependência Supabase. Referências internas e dependências entre etapas consistentes. IBGE docs (403) e download-de-dados da CGU (405) recusaram a requisição automatizada; conferir no navegador.

**Não aplicável nesta etapa:** lint, typecheck, testes e build (não há código).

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
| P3 | Instalar Node 26 LTS e Python 3.14 (`uv python install 3.14`) ou aceitar desenvolver só via containers | usuário | 01 |
| P4 | Plano de trabalho da emenda 71100002 (caso piloto) não fornecido | gestor | 06 (conteúdo real) |
| P5 | Escolher a biblioteca de TOTP e avaliar sua manutenção | etapa 02 | 02 |
| P6 | Encarregado (DPO), política de privacidade e termos, RIPD do piloto | usuário/jurídico | produção |
| P7 | Tipografia final e tokens de design | etapa 05 | 05 |
| P8 | Domínio, SMTP e projeto Coolify de staging | usuário | 02 (SMTP), 15 |

## Próximo passo
Resolver P3 e então executar `prompts/01-fundacao.md` na branch `etapa-01`, criada a partir de `etapa-00`.

Atualizar após cada etapa: commit, comandos executados, resultado, migrações, decisões, limitações, próximas ações.
