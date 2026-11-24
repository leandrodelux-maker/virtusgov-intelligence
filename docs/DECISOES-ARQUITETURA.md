# Registro de decisões de arquitetura
Índice e emendas. Decisões estruturais completas: [adr/0001-arquitetura.md](adr/0001-arquitetura.md).

| # | Data | Decisão | Motivo / evidência |
|---|---|---|---|
| ADR 0001 | 24/11/2026 | Arquitetura base (D1–D13) | etapa 00 |
| E01-1 | 24/11/2026 | **Node 24 local, Node 26 LTS nos contêineres** | Next.js 16.4.6 exige `node >=20.9.0`; instalar Node 26 via winget substituiria o Node do sistema e afetaria outros projetos do usuário. CI e imagens usam `.node-version` = 26. |
| E01-2 | 24/11/2026 | **ESLint 10.15.0** (não 9) | ESLint 9 marcado como "no longer supported" no npm. Plugins de `eslint-config-next` declaram peer só até 9, mas verificado: 113 regras carregadas (react, react-hooks, jsx-a11y, import, @next/next, @typescript-eslint) e lint executado sem erro. Peer warning aceito e monitorado. |
| E01-3 | 24/11/2026 | **TypeScript 5.9.3 apenas em `packages/contracts`** | `openapi-typescript` 7.13.0 (última) declara peer `typescript ^5.x`. Web segue em TS 6.0.3 (ADR D5). |
| E01-4 | 24/11/2026 | **httpx2** (pydantic) no lugar de httpx nos testes | Starlette 1.10 emite deprecação para httpx e importa `httpx2`. Pacote verificado em pypi.org (pydantic/httpx2). |
| E01-5 | 24/11/2026 | Versões publicadas há ≥ ~7 dias; **sem `minimumReleaseAgeExclude`** | pnpm 12 bloqueia pacotes recém-publicados; em vez de excluir a proteção, foram fixadas versões maduras (`@tanstack/react-query` 5.108.0, `lucide-react` 1.74.0). |
| E01-6 | 24/11/2026 | Validação de SQL **sem servidor** com `pglast` 7.24 (parser PostgreSQL 17.7) | Complementa (não substitui) os testes `db`; garante sintaxe PG17 das migrações e de `roles.sql`. |
| E01-7 | 24/11/2026 | Alembic conecta como `virtus_migrator` e executa `SET ROLE virtus_owner`; tabela de versão em `app_meta` | Objetos sempre pertencem a `virtus_owner`; migrator não é dono direto. |
| E01-8 | 24/11/2026 | `virtus_backup` com `BYPASSRLS` + `pg_read_all_data`, somente leitura | `pg_dump` falha em tabelas com FORCE RLS sem BYPASSRLS. Credencial de custódia restrita (OPERACAO.md). |
| E01-9 | 24/11/2026 | Payload de job com chave sensível é **rejeitado** (não redigido) | Redigir silenciosamente corromperia dados; DADOS.md proíbe segredos no payload. |
| E01-11 | 24/11/2026 | **PostgreSQL 17.12 portátil (EDB) para dev e testes neste computador, em dois clusters** (dev 54317, teste 54318), só em 127.0.0.1 | Docker indisponível (WSL desativado) e usuário optou por não usar Docker aqui; papéis valem para o cluster inteiro e os testes redefinem senhas, então testes não podem compartilhar o cluster de dev. Produção continua em contêiner `postgres:17.12-trixie`. |
| E01-12 | 24/11/2026 | Worker só reivindica tipos de job com handler registrado | Defeito encontrado no teste de fumaça: sem handlers, consumia qualquer job e gastava tentativas. |
| E01-10 | 24/11/2026 | GitHub Actions fixadas por **SHA de commit** | Reduz risco de supply chain (tags mutáveis). |
| E02-1 | 24/11/2026 | **TOTP pela `cryptography` 50.0.2** (`hazmat.primitives.twofactor.totp`), não `pyotp` | `pyotp` teve 3 versões em 10 dias (2.11.2→2.12.1) após longo hiato — risco de cadeia de suprimentos; `cryptography` já é dependência (AES-GCM) e implementa RFC 6238. |
| E02-2 | 24/11/2026 | Argon2id **t=2, m=19456 KiB, p=1** (mínimo OWASP) | Menor pico de memória que o padrão do argon2-cffi (64 MiB) — requisito de baixo consumo; rehash automático se os parâmetros mudarem. |
| E02-3 | 24/11/2026 | Operações pré-contexto em funções `SECURITY DEFINER` de `virtus_owner`, com `search_path` fixo e amarradas a `core.current_user_id()` quando possível | Login, sessão, convite, recuperação e rate limit precisam agir antes de existir tenant; runtime não acessa `password_hash`, `token_hash` nem segredo MFA (privilégio por coluna). |
| E02-4 | 24/11/2026 | Policies exigem **membership ativo** além do GUC (`core.current_member_role()`); modo admin exige GUC **e** `is_platform_admin` no banco | Defesa em profundidade: erro da aplicação no contexto não abre dados. Modelo de ameaça: bugs de aplicação (IDOR, filtro ausente); execução arbitrária de SQL como runtime permanece fora do alcance de RLS baseada em GUC (documentado em SEGURANCA.md). |
| E02-5 | 24/11/2026 | CSRF = HMAC(`SESSION_SECRET`, id da sessão), sem estado; + bloqueio de `Origin`/`Sec-Fetch-Site` cross-site | Sincronizado à sessão sem gravar token; CSRF de login coberto pela checagem de origem. |
| E02-6 | 24/11/2026 | Rate limit e contador de falhas em **transações próprias já confirmadas** | Na transação da requisição seriam desfeitos pelo erro 401/429. |
| E02-7 | 24/11/2026 | Tokens de convite e de redefinição no **fragmento** da URL (`#token=`) | Fragmento não vai ao servidor nem ao `Referer`; tokens nunca aparecem em logs nem em respostas da API. |
| E02-8 | 24/11/2026 | Tenant das rotas privadas **somente pela sessão** (`/organizacao/...`), nunca por parâmetro | Atualiza o contrato inicial (`/organizacoes/{id}/membros` → `/organizacao/membros`). |
| E02-9 | 24/11/2026 | Admin da plataforma só pela CLI `virtusgov.scripts.criar_admin` com credencial de migração | Sem cadastro público de administrador (prompt 02). |
| E02-10 | 24/11/2026 | E-mail com backends `smtp`/`arquivo`/`memoria`/`desativado`; envio síncrono por ora | Outbox assíncrono fica na etapa 13. |
