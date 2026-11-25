# Guia de deploy — Coolify (etapa 15)
Nenhum deploy foi feito. Para implantar numa VPS real é preciso:
- aprovação explícita;
- backup externo funcionando;
- restauração testada no ambiente de destino;
- checklist de segurança (`docs/CHECKLIST-SEGURANCA.md`) sem itens bloqueantes.

## Coolify com banco existente (caminho simplificado)
Para um servidor Coolify que **já tem um PostgreSQL 17** (de outros projetos): `compose.coolify.yaml`.

- **Não sobe banco.** O job `virtus-preparar-banco` (`infra/postgres/preparar-banco-existente.sh`) cria no servidor existente:
  - o banco `virtus_intelligence`, a partir do `template0`;
  - os papéis do `roles.sql`.

  Ele não toca em outros bancos e recusa servidores que não sejam PostgreSQL 17 ou credenciais sem superusuário.
- **Servidor compartilhado:** o `virtus_backup` fica **sem login e sem `pg_read_all_data`**. Esse privilégio daria leitura aos bancos dos outros projetos.
  - Até o backup do projeto ser configurado, inclua este banco no backup agendado do próprio recurso de banco no Coolify.
  - O volume `documents` precisa de cópia à parte.
- **Sem registro de imagens:** o Coolify compila as imagens a partir do repositório (`build:`). Rollback = fazer deploy do commit anterior.
- **Segredos gerados pelo Coolify:**
  - `SERVICE_PASSWORD_64_*`: senhas dos papéis e `SESSION_SECRET`;
  - `SERVICE_REALBASE64_32_MFA`: chave do MFA.

  Depois do primeiro deploy, copie esses valores para um gerenciador de senhas. Perder a chave do MFA invalida o MFA de todos os usuários.

### Passo a passo
1. **DNS:** registro A do domínio (ex.: `staging.seudominio.com.br`) para o IP da VPS.
2. **Recurso:** no Coolify, em um projeto e ambiente **próprios** (não dentro de outro projeto), escolha **+ New → Private Git Repository (with Deploy Key)**.
   - A chave pública vai em GitHub → Settings → Deploy keys, **sem** permissão de escrita.
   - Build Pack: **Docker Compose**. Base Directory: `/`. Docker Compose Location: `/compose.coolify.yaml`.
3. **Variáveis** (Environment Variables) — só estas são digitadas:

   | Variável | Valor |
   |---|---|
   | `APP_BASE_URL` | `https://staging.seudominio.com.br` |
   | `BANCO_HOST` | Nome do contêiner do banco: o trecho depois do `@` e antes do `:5432` na **Internal URL** do recurso de banco |
   | `BANCO_ADMIN_USUARIO` / `BANCO_ADMIN_SENHA` | Usuário e senha do banco existente (página do recurso de banco). **Só no primeiro deploy** |

   Opcionais:
   - `BANCO_REDE`: padrão `coolify`. Troque se o banco estiver em outro destino.
   - `APP_ENV`: padrão `staging`; use `production` depois de validar.
   - `DADOS_ABERTOS_UFS`: padrão `GO`; vazio desliga as cargas semanais.
   - `CGU_API_KEY`: chave **nova**, P2.
   - SMTP e IA: `IA_PROVEDOR` padrão `nenhum`.
4. **Domínio:** apenas no serviço `web`: `https://staging.seudominio.com.br:3000`. O `:3000` é a porta interna.
5. **Deploy:** a ordem é `virtus-preparar-banco` → `virtus-migrate` → `virtus-api` e `virtus-worker` → `web`. Os dois jobs saem com código 0 e ficam fora do indicador de saúde (`exclude_from_hc`).
6. **Depois do primeiro deploy bem-sucedido:** apague `BANCO_ADMIN_USUARIO` e `BANCO_ADMIN_SENHA` do recurso. O job passa a só registrar "nada a fazer".
   - Para trocar senhas dos papéis depois, preencha as duas de novo e faça um novo deploy.
7. **Smoke test:** `scripts/smoke.sh https://staging.seudominio.com.br` deve terminar com **SMOKE TEST APROVADO**.
8. **Administrador:** no terminal do Coolify, no contêiner `virtus-api`, defina `MIGRATION_DATABASE_URL` com o papel `virtus_migrator` e rode `python -m virtusgov.scripts.criar_admin --email <email> --nome "<nome>"`. A senha é pedida sem eco. Ative o MFA no primeiro acesso.

**Memória:** API, worker e web têm limite de 1 GB cada; o banco é o existente. O antivírus (P17) não faz parte deste caminho.

**Validação local:** em 24/11/2026, este caminho foi simulado com Docker. Detalhes em `docs/evidencias/2026-11-24-coolify-banco-existente.md`.

## Topologia
| Serviço | Imagem | Rede | Exposição | Memória inicial |
|---|---|---|---|---|
| `postgres` | `infra/docker/postgres.Dockerfile`: oficial `postgres:17.12-trixie@sha256:cdbfb3de…` sem `gosu`, como usuário `postgres` (P37) | `backend` (interna) | nenhuma | 3 GB |
| `migrate` | imagem da API | backend | nenhuma (job único) | — |
| `api` | `infra/docker/api.Dockerfile` | backend + frontend | nenhuma (só pela web) | 1 GB |
| `worker` | mesma imagem da API; monta o volume `documents` (expurgo por retenção e encerramento) | backend + `saida` (só saída para a internet: fontes oficiais, SMTP, WAHA) | nenhuma | 1 GB |
| `web` | `infra/docker/web.Dockerfile` | frontend | proxy do Coolify → porta 3000 | 1 GB |
| `backup` (overlay `compose.backup.yaml`) | `infra/docker/backup.Dockerfile` | backend | nenhuma (job sob demanda) | — |
| `clamav` (overlay **opcional** `compose.antivirus.yaml`, P17) | `clamav/clamav:1.5.5-debian13-slim@sha256:85f35b3e…` | backend + `saida` (atualização das assinaturas) | nenhuma | 2 GB (mediu ~1 GB) |

- O navegador só fala com a `web`; ela repassa `/api/v1` para `http://api:8000`.
- **Volumes:**
  - `pgdata`: banco;
  - `documents`: documentos privados dos dossiês e logos.

  Os dois entram no backup.
- **Endurecimento:**
  - `api`, `worker` e `migrate` rodam com sistema de arquivos somente leitura, `/tmp` em memória, `cap_drop: ALL` e `no-new-privileges`;
  - a `web` usa `cap_drop: ALL` e `no-new-privileges`;
  - os usuários dos contêineres não são root.
- **Healthchecks:**

  | Serviço | Verificação |
  |---|---|
  | `api` | `/api/v1/saude/pronto` (banco e volume de documentos gravável) |
  | `worker` | arquivo de vida atualizado nos últimos 2 minutos |
  | `web` | `GET /` |
  | `postgres` | `pg_isready` |

## Ambientes
Staging e produção ficam em projetos ou ambientes separados no Coolify, com **segredos exclusivos** e banco e volumes próprios.

- `APP_ENV=staging` já exige `SESSION_SECRET` próprio, `MFA_ENCRYPTION_KEY`, HTTPS e MFA de administradores, como em produção.
- Dados reais só em produção. Staging usa dados públicos e organizações de teste.

## Variáveis (Coolify → Environment Variables)
| Grupo | Variáveis | Observação |
|---|---|---|
| Imagens | `VIRTUS_API_IMAGE`, `VIRTUS_WEB_IMAGE`, `VIRTUS_BACKUP_IMAGE`, `VIRTUS_POSTGRES_IMAGE` | Tag fixa (o SHA do commit publicado pelo workflow de deploy) |
| Banco | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `VIRTUS_{MIGRATOR,RUNTIME,INGESTION,BACKUP}_PASSWORD` | Senhas aleatórias seguras para URL (≥ 32), por exemplo `SERVICE_PASSWORD_64_*` do Coolify |
| Aplicação | `APP_BASE_URL` (https), `SESSION_SECRET` (≥ 32, **igual na API e no worker**), `MFA_ENCRYPTION_KEY` | `python -c "import base64,os;print(base64.urlsafe_b64encode(os.urandom(32)).decode())"` |
| E-mail | `MAIL_BACKEND=smtp`, `MAIL_FROM`, `SMTP_*` | Sem SMTP, convites e alertas não saem (P20) |
| Fontes | `CGU_API_KEY` | Chave **nova** (P2); a antiga está comprometida |
| IA | `IA_PROVEDOR` (`nenhum`, `anthropic`, `openai` ou `gemini`), `IA_MODELO`, `IA_ESFORCO`, `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY` | Só com autorização de custo (P25); o modelo precisa estar na tabela de preços |
| Dados abertos | `DADOS_ABERTOS_UFS` (ex.: `GO`) | Liga as cargas semanais sem chave (download de emendas da CGU e Transferegov) |
| Manutenção | `MANUTENCAO_CARENCIA_DIAS` (30), `MANUTENCAO_REMOVER_ORFAOS` (`false`) | Ver `runbooks/incidentes.md` antes de ligar a remoção de órfãos |
| Antivírus | `compose.antivirus.yaml` define `CLAMAV_HOST` na API | Com o overlay, upload sem verificação é recusado (503) |
| WhatsApp | `WAHA_*` | Desligado (P19) |

**Web:** além de `SERVICE_URL_WEB_3000`, recebe `APP_BASE_URL`, usado em canonical, Open Graph, robots e sitemap do portal, e `API_INTERNAL_URL`.

**Domínio:** a `web` declara `SERVICE_URL_WEB_3000`. O Coolify atribui o domínio configurado e roteia para a porta 3000 (documentação oficial: *Docker Compose › Generate domains for services*). HTTPS fica a cargo do Coolify.

**Migração no indicador de saúde:** se o Coolify marcar o recurso como "unhealthy" por causa do `migrate`, que termina depois de rodar, acrescente `exclude_from_hc: true` a esse serviço no editor do Coolify. A documentação oficial recomenda isso para jobs pontuais. A chave não entra no arquivo porque o `docker compose` puro a recusaria.

## Ordem combinada (24/11/2026)
O usuário definiu como **últimas** etapas, nesta ordem:
1. a troca da chave CGU (P2);
2. o staging no Coolify (P32);
3. a cópia de backup fora da VPS.

Tudo abaixo está pronto para quando forem autorizadas.

## Primeiro deploy (staging)
1. **Imagens:** rode o workflow **Deploy** (`workflow_dispatch`, ambiente `staging`). Ele publica no GHCR as quatro imagens (api, web, backup e postgres) com a tag do commit.
2. **Recurso no Coolify:** crie um recurso Docker Compose apontando para `compose.prod.yaml`, mais `compose.antivirus.yaml` se houver memória para o ClamAV, e preencha as variáveis.
3. **Subida:** faça o deploy.
   - O `postgres` cria os papéis (`infra/postgres/init/10-roles.sh` + `roles.sql`).
   - O `migrate` roda `alembic upgrade head` uma única vez; `api` e `worker` só sobem depois dele.
4. **Smoke test:** `scripts/smoke.sh https://<domínio-de-staging>` deve terminar com **SMOKE TEST APROVADO**.
5. **Admin da plataforma:** num contêiner da imagem da API com `MIGRATION_DATABASE_URL` (papel `virtus_migrator`), rode `python -m virtusgov.scripts.criar_admin --email <email> --nome "<nome>"`. A senha é pedida no terminal, sem eco. Ative o MFA no primeiro acesso.
6. **Backup e restauração:** faça o primeiro backup e a **restauração de teste**, seguindo `docs/runbooks/backup-e-restauracao.md`.

## Produção
Mesmo procedimento, depois de:
- staging validado;
- checklist de segurança sem bloqueios;
- autorização explícita.

Detalhes de rollback em `docs/runbooks/deploy-e-rollback.md`.

## CI/CD
- **`.github/workflows/ci.yml`:**
  - lint, tipos, testes com PostgreSQL 17 real (nenhum teste de banco pode ser pulado), contrato OpenAPI→TS;
  - `pip-audit` e `pnpm audit`;
  - validação dos compose (incluindo os overlays de backup e antivírus), `shellcheck` dos scripts, build das 4 imagens e Trivy (HIGH/CRITICAL).
- **`.github/workflows/deploy.yml`:**
  - manual, com aprovação pelo GitHub Environment;
  - publica as imagens e, opcionalmente, chama `POST /api/v1/deploy` do Coolify;
  - segredos: `COOLIFY_URL`, `COOLIFY_TOKEN` (permissão `deploy`), `COOLIFY_RESOURCE_UUID`.

Todas as Actions estão fixadas por SHA. **Pendência B2:** o repositório ainda não tem remote, então o CI nunca rodou no GitHub.

## Proxy
O Coolify gerencia o proxy e o TLS. Para um ambiente sem Coolify, há um exemplo em `infra/proxy/`. Em qualquer caso, os requisitos são:
- corpo de requisição de até 25 MB (uploads de 20 MB);
- timeouts de 120 s, que a IA pode precisar;
- repasse de `X-Forwarded-*`;
- HSTS na borda.
