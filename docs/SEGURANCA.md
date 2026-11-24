# Segurança — controles implementados e planejados
Estado em 24/11/2026 (fim da etapa 01). "Implementado" ≠ "validado em banco real" (ver RELATORIO-TESTES.md).

## Implementado (etapa 01)
| Controle | Onde | Validação |
|---|---|---|
| Papéis separados; runtime/ingestion sem superuser, sem BYPASSRLS, sem CREATEDB/CREATEROLE | `infra/postgres/roles.sql` | sintaxe PG17 (pglast); execução real **pendente** (B1) |
| Objetos pertencem a `virtus_owner` (NOLOGIN); migrator usa `SET ROLE` | `migrations/env.py` | pendente (B1) |
| `REVOKE ALL` em `public`, no banco e nos schemas para PUBLIC | `roles.sql`, migração 0001 | pendente (B1) |
| Auditoria append-only (sem UPDATE/DELETE para runtime + trigger que rejeita mutação e TRUNCATE) | migração 0001 | pendente (B1) |
| Senhas de papéis ≥ 16 caracteres, aplicadas via `format('%L')` | `roles.sql` | sintaxe |
| Segredos só por ambiente; `SecretStr` evita senha em repr/log | `config.py` | teste unitário |
| Logs JSON com redação recursiva (password, token, secret, authorization, cookie, cpf, api_key, chave…) | `logging.py` | teste unitário |
| Erros RFC 9457 sem stack trace nem detalhe interno; 500 genérico | `api/errors.py` | testes unitários |
| Readiness não vaza mensagem do banco | `api/health.py` | teste unitário |
| `X-Request-Id` validado (UUID) — impede injeção de cabeçalho/log | `api/middleware.py` | teste unitário |
| Payload de fila não aceita segredos | `queue/jobs.py` | teste unitário |
| Docs da API desligadas em produção | `api/app.py` | — |
| Cabeçalhos: nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy; sem `X-Powered-By` | `next.config.ts` | build |
| Contêineres com usuário não-root; banco sem portas em produção; rede `backend` interna | Dockerfiles, `compose.prod.yaml` | `compose config`; build pendente (B1) |
| Dependências fixadas por lockfile; auditoria pip-audit e pnpm audit; Actions por SHA | `uv.lock`, `pnpm-lock.yaml`, CI | executado localmente: 0 vulnerabilidades |

## Planejado
- Etapa 02: autenticação (Argon2id, sessões opacas com hash, cookie `__Host-`), CSRF, rate limit, MFA admin, RLS FORCE em `workspace`, testes A/B de tenant (falha = crítica).
- Etapa 05: CSP com nonce. Etapa 06: upload seguro (MIME, tamanho, nomes aleatórios, path traversal).
- Etapa 12: defesa contra prompt injection e SSRF. Etapa 15: checklist de segurança de produção.
