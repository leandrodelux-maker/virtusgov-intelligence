# Segurança — controles implementados e planejados
Estado em 24/11/2026 (fim da etapa 01). Itens de banco abaixo foram **validados em PostgreSQL 17.12 real** pelos testes `db` (ver RELATORIO-TESTES.md).

## Implementado (etapa 01)
| Controle | Onde | Validação |
|---|---|---|
| Papéis separados; runtime/ingestion sem superuser, sem BYPASSRLS, sem CREATEDB/CREATEROLE | `infra/postgres/roles.sql` | validado (testes `db`) |
| Objetos pertencem a `virtus_owner` (NOLOGIN); migrator usa `SET ROLE` | `migrations/env.py` | validado (testes `db`) |
| `REVOKE ALL` em `public`, no banco e nos schemas para PUBLIC | `roles.sql`, migração 0001 | aplicado no bootstrap real; **sem teste específico** (adicionar na etapa 02) |
| Auditoria append-only (sem UPDATE/DELETE para runtime + trigger que rejeita mutação e TRUNCATE) | migração 0001 | validado (testes `db`) |
| Senhas de papéis ≥ 16 caracteres, aplicadas via `format('%L')` | `roles.sql` | executado via `psql` real; rejeição de senha curta **sem teste específico** |
| Segredos só por ambiente; `SecretStr` evita senha em repr/log | `config.py` | teste unitário |
| Logs JSON com redação recursiva (password, token, secret, authorization, cookie, cpf, api_key, chave…) | `logging.py` | teste unitário |
| Erros RFC 9457 sem stack trace nem detalhe interno; 500 genérico | `api/errors.py` | testes unitários |
| Readiness não vaza mensagem do banco | `api/health.py` | teste unitário |
| `X-Request-Id` validado (UUID) — impede injeção de cabeçalho/log | `api/middleware.py` | teste unitário |
| Payload de fila não aceita segredos | `queue/jobs.py` | teste unitário |
| Docs da API desligadas em produção | `api/app.py` | — |
| Cabeçalhos: nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy; sem `X-Powered-By` | `next.config.ts` | build |
| Contêineres com usuário não-root; banco sem portas em produção; rede `backend` interna | Dockerfiles, `compose.prod.yaml` | `compose config`; build no ambiente de publicação (P10) |
| Dependências fixadas por lockfile; auditoria pip-audit e pnpm audit; Actions por SHA | `uv.lock`, `pnpm-lock.yaml`, CI | executado localmente: 0 vulnerabilidades |

## Implementado (etapa 02) — validado em PostgreSQL 17.12 real
| Controle | Onde |
|---|---|
| RLS ENABLE + **FORCE** em `core.organizations, users, memberships, invitations, sessions, password_resets, rate_limits`, `workspace.saved_searches`, `audit.events`; policies `TO virtus_runtime` exigindo membership ativo | migração 0002 |
| Contexto por transação (`set_config(..., true)`) — sem vazamento no pool | `api/context.py` |
| Privilégio por coluna: runtime não lê `password_hash`, `mfa_secret_encrypted`, contadores, `token_hash` | migração 0002 |
| Funções `SECURITY DEFINER` com `search_path = pg_catalog, pg_temp`, nomes qualificados, sem EXECUTE público | migração 0002 |
| FK composta `(organization_id, created_by)` → membership da mesma organização | `workspace.saved_searches` |
| Argon2id OWASP + rehash; política 12–128 caracteres, sem e-mail, sem repetição | `security/passwords.py` |
| Sessão opaca 256 bits, só SHA-256 no banco; ociosa 30 min, absoluta 12 h; revogação; cookie `__Host-virtus_session` HttpOnly/Secure/SameSite=Lax | `api/routes/auth.py`, `core.resolve_session` |
| CSRF HMAC vinculado à sessão + bloqueio de `Origin`/`Sec-Fetch-Site` cross-site | `api/context.py`, `api/middleware.py` |
| Rate limit (login 5/15 min por e-mail e 30/15 min por IP; recuperação; MFA; convites) com chaves HMAC; bloqueio de conta 15 min após 10 falhas | `core.hit_rate_limit`, `core.register_login_result` |
| Respostas sem enumeração (login e recuperação); verificação contra hash fictício | `api/routes/auth.py` |
| MFA TOTP com segredo cifrado (AES-256-GCM, AAD = id do usuário) e anti-replay por passo; obrigatório para admins em staging/produção | `security/totp.py`, `security/crypto.py`, `core.use_own_mfa_step` |
| Convites de uso único, 7 dias, conta existente exige login do dono; tokens no fragmento da URL | `core.accept_invitation` |
| Último administrador protegido (trigger serializado por organização) | `core.guard_last_admin` |
| RBAC no backend (`require_permission`) **e** no banco (`core.current_has_permission`) | rotas + policies |
| Admin da plataforma só via CLI com credencial de migração; ações globais auditadas | `scripts/criar_admin.py`, `api/routes/admin.py` |
| Auditoria de login (sucesso/falha), logout, troca de organização, senha, MFA, convites, membros, buscas e admin | `audit.py` |

### Modelo de ameaça (limites conhecidos)
- A RLS por GUC protege contra **erros da aplicação** (IDOR, filtro esquecido, contexto errado). Quem obtiver execução arbitrária de SQL como `virtus_runtime` pode alterar GUCs — mitigado por SQL 100% parametrizado, privilégios mínimos e ausência de acesso a colunas secretas.
- `--forwarded-allow-ips "*"` no Uvicorn confia em `X-Forwarded-For`: em produção a API deve ser acessível **apenas** pelo proxy (rede interna) — revisar na etapa 15.
- Envio de e-mail síncrono pode revelar existência de conta por tempo de resposta na recuperação (diferença pequena); outbox na etapa 13 elimina.

## Implementado (etapas 05–06)
| Controle | Onde |
|---|---|
| Upload: limite de tamanho em fluxo, tipo por assinatura, extensão coerente, zip bomb, nome sanitizado | `security/uploads.py`, `routes/dossies.py` |
| Armazenamento privado por organização com chave aleatória; SHA-256 verificado no download; `nosniff` + `attachment` + `no-store` | `storage.py`, `routes/dossies.py` |
| Tabelas `workspace.*` do dossiê com RLS FORCE, FKs compostas e escrita só por papéis com permissão | migração 0005 |
| Download e envio de versões auditados | `audit.events` |
| CSV com neutralização de fórmulas | `exports.py` |

## Implementado (etapa 13 — alertas)
| Controle | Onde |
|---|---|
| Worker (`virtus_ingestion`) **sem acesso ao schema `workspace`** (invariante testada); opera só por funções SECURITY DEFINER `ingestion.alertas_gerar/reservar/concluir`, que conferem acesso do usuário a cada passo | migração 0012, `test_migrations_roles.py`, `test_alertas.py` |
| Assinaturas com RLS FORCE: cada usuário só vê/altera as próprias; entregas da organização só com `auditoria.ler` | migração 0012 |
| Descadastro sem login por token HMAC (SESSION_SECRET, domínio `alertas.descadastro`); banco guarda só o SHA-256; idempotente; rate limit por IP | `alertas/envio.py`, `routes/alertas.py` |
| Usuário suspenso/sem permissão: nada é gerado e entregas pendentes são canceladas (`sem_acesso`) | `ingestion.alertas_reservar` |
| Erros de entrega registrados só como classe/código (sem conteúdo, destinatário ou chave); telefone (WhatsApp) só com consentimento e devolvido mascarado | `alertas/canais.py`, `routes/alertas.py` |
| Eventos só de fontes ativas com contrato verificado; cada evento aponta registro, versão e hash do payload oficial | `alertas/deteccao.py` |
| E-mail "desativado" não conta como canal: entrega fica pendente em vez de constar como enviada | `alertas/processamento.py` |

Limite conhecido: entrega "pelo menos uma vez" — se o worker cair entre o envio e a conclusão, o lease vence e a mensagem é reenviada (Message-ID determinístico permite descarte no destino).

## Implementado (etapa 12 — assistente IA)
| Controle | Onde |
|---|---|
| IA desligada por padrão; habilitar exige `admin_org` + aceite da política versionada; política nova exige novo aceite | `routes/ia.py`, `workspace.ai_settings` |
| Provedor e chave só no servidor (`IA_PROVEDOR`, `ANTHROPIC_API_KEY`); host fixo em lista de permissão; modelo sem preço conhecido é recusado | `ia/provedores.py` |
| Sem ferramentas para o modelo (sem busca de URL, sem ações) — sem SSRF via IA | `ia/provedores.py` |
| Prompt injection: documentos escapados dentro de `<documento>` e tratados como dado; trechos com padrões de instrução marcados (`suspicious`) e alertados | `ia/assistente.py`, `ia/seguranca.py` |
| Citações verificadas no servidor (fonte existente + trecho literal); afirmações sem evidência descartadas; linguagem de autorização de despesa bloqueada | `ia/assistente.py` |
| Verificações de plano, elegibilidade e autorização calculadas pelo sistema (não pelo modelo); autorização sempre `requer_revisao_juridica` | `ia/assistente.py` |
| Minimização: só trechos recuperados (≤ 6, ≤ 40 mil caracteres) com CPF/e-mail/telefone mascarados | `ia/seguranca.py` |
| Custo: teto estimado antes da chamada, custo real por pergunta, orçamento mensal por organização, 30 perguntas/hora por usuário | `ia/precos.py`, `routes/ia.py` |
| Perguntas/respostas com RLS (autor; revisores/auditoria veem a organização); auditoria sem conteúdo | migração 0013 |
| PDF não confiável: extração com limite de páginas/caracteres; falha vira lacuna, não erro | `ia/extracao.py` |

Limites conhecidos: heurísticas de injeção não pegam toda variação (por isso as garantias não dependem delas); extração de PDF roda no processo da API (avaliar isolamento junto com P17).

## Implementado (etapa 14 — SaaS)
| Controle | Onde |
|---|---|
| Limites do plano aplicados por **trigger** (membros, convites, dossiês, armazenamento, alertas, orçamento de IA), com bloqueio da linha do plano para serializar concorrência; SQLSTATE `VG001` → 409 | migração 0014, `errors.py` |
| Arquivo gravado e recusado pelo banco é removido (sem órfãos) | `routes/dossies.py`, `storage.py` |
| Portal público: projeção por **lista branca** congelada no rascunho; nenhum documento, arquivo, hash, lançamento, justificativa interna ou nome de pessoa; cópia em `public_data` só na publicação | `routes/saas.py`, migração 0014 |
| Quatro olhos: quem prepara não aprova (`VG002` → 403); publicar/rejeitar/retirar só por funções com `portal.aprovar`; UPDATE direto não alcança publicação aprovada (RLS) e o papel runtime não escreve no portal | migração 0014, `test_saas.py` |
| Perfil público e solicitação de acesso por funções SECURITY DEFINER mínimas (contexto anônimo não lê tabelas privadas) | migração 0014 |
| Administração da plataforma restrita a admin global; faturas/plano visíveis só ao `admin_org` da própria organização; ações da plataforma sobre a organização entram na auditoria dela | rotas `/admin`, política `events_insert` |
| Logo só PNG/JPEG (assinatura do arquivo), ≤ 256 KB, servida com `nosniff` e verificação de SHA-256 | `routes/saas.py` |
| Encerramento: confirmação pelo slug, execução pela plataforma, acesso bloqueado, **nada apagado**; expurgo só após a maior retenção dos documentos (P16) | `core.admin_encerrar_organizacao` |
| Exportação dos próprios dados (ZIP com manifesto SHA-256), só `admin_org`, auditada | `routes/saas.py` |

## Implementado (etapa 15 — operação)
| Controle | Onde |
|---|---|
| CSP (`default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`…), HSTS, nosniff, DENY, sem X-Powered-By | `apps/web/next.config.ts`; conferido por `scripts/smoke.sh` |
| Contêineres sem root, `cap_drop: ALL`, `no-new-privileges`; API/worker/migrate com raiz somente leitura e `/tmp` em memória | `compose.prod.yaml` |
| PostgreSQL por digest, sem porta, rede interna; ajuste inicial e log de queries lentas/locks | `compose.prod.yaml` |
| Backup criptografado obrigatório (gpg AES-256) com manifesto SHA-256; restauração só em banco/diretório novos e verificada (contagens + hash de cada documento) | `scripts/backup.sh`, `scripts/restore.sh` |
| Log de acesso com duração, rota anonimizada, sem query/corpo | `api/middleware.py` |
| Métricas de operação só para admin da plataforma (contagens, sem conteúdo de tenant) | `core.metricas_operacao()`, `/admin/operacao` |
| Deploy só manual com aprovação (GitHub Environments); Actions fixadas por SHA; Trivy + pip-audit + pnpm audit | `.github/workflows/` |

| Rede `saida` só para o worker (fontes oficiais, SMTP, WAHA); banco só em rede interna | `compose.prod.yaml` (defeito real corrigido em 24/11/2026) |
| Imagens finais sem gerenciadores de pacote não usados (pip, npm, corepack) e sem `gosu` no backup; Trivy sem HIGH/CRITICAL corrigíveis | `infra/docker/*.Dockerfile` |

Checklist de produção: `docs/CHECKLIST-SEGURANCA.md`.

## Implementado (etapa 16 — finalização)
- **CSP com nonce** (`apps/web/src/proxy.ts`): nonce de 128 bits por requisição, `'strict-dynamic'`, sem `'unsafe-inline'` em scripts. App privado e API com `noindex`; só o portal é indexável.
- **Códigos de recuperação do MFA:** 10 códigos de uso único, guardados só como HMAC (subchave da `MFA_ENCRYPTION_KEY` + id do usuário). Gerar exige a senha atual, regenerar invalida os anteriores, usar é auditado e o limite de tentativas é o mesmo do TOTP.
- **Antivírus de uploads (ClamAV, INSTREAM):** obrigatório quando configurado. Antivírus fora do ar faz o upload ser recusado com 503, nunca aceito sem verificação.
- **E-mail transacional em fila cifrada** (AES-256-GCM): o link de uso único não fica em claro no banco, e o conteúdo é apagado ao concluir. A reserva e a conclusão usam lease e fencing.
- **Retenção:**
  - exclusão lógica auditada, com motivo, e bloqueada para evidência em uso;
  - expurgo só após a carência e o fim da retenção;
  - o texto indexado para a IA é apagado junto;
  - o expurgo da organização encerrada mantém só o que tem base legal (faturas e auditoria).
- **Worker** continua sem acesso ao `workspace`: tudo passa por funções SECURITY DEFINER do schema `ingestion`.
- **Fontes externas:** o Transferegov é consultado com `select` explícito (banco, agência e conta nunca são pedidos). Do download da CGU, só pessoa jurídica é guardada; CPF nunca, nem mascarado.
- **Adaptadores de IA:**
  - OpenAI e Gemini com `store: false`;
  - sem ferramentas;
  - host fixo, sem redirecionamento;
  - erros sem conteúdo.
- **Imagem do banco sem `gosu`**, como usuário `postgres` (Trivy: 0 HIGH/CRITICAL).

## Planejado
- Alertador externo (P33), renovação automática de digests (P34, depende do remote) e validação real dos canais (SMTP de provedor, WAHA e IA).
