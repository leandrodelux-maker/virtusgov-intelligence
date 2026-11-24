# Etapa 02 — Identidade e isolamento: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** autenticação própria, multi-tenant com RLS FORCE e RBAC no backend, com testes A/B de tenant em PostgreSQL 17 real.

**Architecture:** identidade em `core` com RLS FORCE; operações pré-contexto (login, sessão, convite, recuperação, rate limit) em funções `SECURITY DEFINER` de `virtus_owner` com `search_path` fixo e policy explícita para o owner. Contexto por transação via `set_config(..., true)`: `app.user_id`, `app.organization_id`, `app.platform_admin`. API define o contexto só após validar sessão e membership.

**Tech Stack:** argon2-cffi 25.1 (Argon2id, OWASP t=2 m=19456 p=1), cryptography 50.0.2 (AES-GCM para segredo TOTP; TOTP RFC 6238), FastAPI, SQLAlchemy Core, psycopg.

**Spec:** prompts/02-seguranca.md, ADR 0001 D3/D8/D11, DADOS.md, docs/contratos/0001-convencoes-api.md

## Global Constraints
- Cookie `__Host-virtus_session`: HttpOnly, Secure (exceto `APP_ENV=development|test`), SameSite=Lax, Path=/. Token 256 bits; banco guarda só SHA-256.
- Sessão: ociosa 30 min (renovada a cada uso), absoluta 12 h. Revogação imediata. Logout revoga.
- CSRF: `X-CSRF-Token` = HMAC-SHA256(`SESSION_SECRET`, `csrf:` + session_id) em POST/PUT/PATCH/DELETE autenticados + checagem de `Origin` contra `APP_BASE_URL`.
- Senha: 12–128 caracteres; Argon2id; rehash quando parâmetros mudarem.
- Rate limit (janela fixa, chave = SHA-256): login 5/15 min por e-mail e 30/15 min por IP; recuperação 3/h por e-mail; bloqueio de conta 15 min após 10 falhas seguidas.
- Sem cadastro público. Admin da plataforma só por CLI com credencial de migração. Organização criada só por admin da plataforma.
- 404 (não 403) para recurso de outro tenant. Mensagens PT-BR sem enumeração de usuários.
- Papéis: `admin_org`, `gestor`, `analista`, `controle_interno`, `leitor`; `is_platform_admin` global.
- MFA TOTP obrigatório para admin da plataforma e `admin_org` quando `APP_ENV` ∈ {staging, production}; em dev é opcional.

## Review Focus
- Conexão do pool reutilizada após requisição do tenant A → nova transação sem contexto não vê nada (teste com pool_size=1).
- Usuário de A envia `organization_id` de B no corpo/rota → 404 e nenhuma escrita (teste).
- Sessão revogada/expirada usada de novo → 401 (teste).
- Convite reutilizado ou expirado → recusado; aceitar convite não eleva papel além do convidado (teste).
- Último `admin_org` não pode ser rebaixado/desativado (teste).

---

### Task 1: Migração 0002 — identidade, RLS e funções
`core.organizations, users, memberships, permissions, role_permissions, invitations, sessions, password_resets, rate_limits`; `workspace.saved_searches`; RLS FORCE em todas + `audit.events`; funções `core.current_user_id()`, `core.current_org_id()`, `core.is_platform_admin()`; DEFINER: `auth_credentials`, `create_session`, `resolve_session`, `revoke_session`, `revoke_user_sessions`, `set_session_org`, `mark_session_mfa`, `hit_rate_limit`, `register_login_result`, `create_invitation`, `accept_invitation`, `request_password_reset`, `reset_password`, `get_mfa_secret`, `set_mfa_secret`. Testes `db`: runtime não lê `password_hash`; A não vê linhas de B em toda tabela privada; pooling; funções com `search_path` fixo.

### Task 2: Primitivas de segurança (unitário)
`security/passwords.py` (hash/verify/needs_rehash/validate_policy), `security/tokens.py` (new_token, hash_token, csrf_token, verify_csrf), `security/totp.py` (gerar segredo, URI otpauth, verificar com janela ±1 e anti-replay), `security/crypto.py` (AES-GCM com `MFA_ENCRYPTION_KEY`).

### Task 3: Contexto de requisição e dependências FastAPI
`api/deps.py`: `get_session` (cookie → resolve_session), `require_user`, `require_org`, `require_permission(code)`, `tenant_tx` (begin + set_config). CSRF/Origin middleware.

### Task 4: Endpoints auth/sessão/MFA/recuperação/convites/membros/admin/auditoria/buscas salvas
Contrato em OpenAPI; testes de API com banco real (A/B tenants, sessão expirada, revogação, CSRF, rate limit, convites, último admin).

### Task 5: CLI de admin, e-mail (SMTP / arquivo / memória), web (login, recuperação, convite, MFA, seleção de organização), documentação e STATUS.
