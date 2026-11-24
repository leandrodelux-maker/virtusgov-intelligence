# Pendências e bloqueios
Atualizado em 24/11/2026. Fonte única detalhada; STATUS.md resume.

## Bloqueios (exigem intervenção humana)
| ID | Bloqueio | Impacto | Como resolver |
|---|---|---|---|
| ~~B1~~ | **Resolvido para dev/testes em 24/11/2026**: PostgreSQL 17.12 portátil autorizado pelo usuário (`scripts/postgres-portatil.ps1`). Docker segue indisponível neste computador **por decisão do usuário** — imagens e compose serão validados no ambiente de publicação (P10). Registro original: **Docker Desktop não inicia**: o serviço Windows `LxssManager` (WSL) está *Disabled*; a sessão não tem privilégio de administrador | Sem PostgreSQL 17: testes `db` (migrações, papéis, fila, RLS), `docker compose up` e build de imagens não podem ser executados | Em PowerShell **como administrador**: `Set-Service LxssManager -StartupType Manual; Start-Service LxssManager` e reabrir o Docker Desktop. Alternativa: autorizar o uso dos binários portáteis oficiais do PostgreSQL 17.12 (EDB) já baixados em `%LOCALAPPDATA%\virtusgov-tools\dl\pg.zip` (a execução foi bloqueada pela política de permissões desta sessão) |
| B2 | Sem remote GitHub / autorização de push | CI não executa | Criar repositório privado e autorizar push |

## Pendências
| ID | Pendência | Bloqueia |
|---|---|---|
| P2 | Nova chave CGU (revogar a compartilhada) | integração real CGU (etapa 04+) |
| P4 | Plano de trabalho da emenda 71100002 | conteúdo real do dossiê piloto (06) |
| ~~P5~~ | ~~Biblioteca TOTP~~ — resolvido: `cryptography` (E02-1) | — |
| P11 | Códigos de recuperação de MFA (hoje a recuperação é pela redefinição por admin da plataforma) | conveniência; antes de produção |
| P12 | Limpeza periódica de `core.rate_limits`, sessões expiradas e convites vencidos (job agendado) | etapa 03 (scheduler) |
| P13 | E-mail assíncrono via outbox (hoje síncrono na requisição) | etapa 13 |
| P14 | Central de integrações e busca de municípios na interface (API pronta na etapa 03) | etapa 05 |
| P16 | Retenção: exclusão lógica e expurgo de arquivos após `retention_until` (job agendado) | etapa 15 |
| P17 | Antivírus/sandbox para uploads (ex.: ClamAV) — avaliar custo de memória na VPS | antes de produção |
| P18 | Verificar em fonte oficial a adoção do **CNPJ alfanumérico** pela Receita Federal (norma de 2024 com vigência prevista para 2026); hoje todas as restrições aceitam só 14 dígitos | integrações e cadastros |
| P15 | Formato textual dos valores e datas da CGU e critério de fim da paginação (OpenAPI só diz `string`) — confirmar com a 1ª resposta real | etapa 04 (depende de P2) |
| P6 | Encarregado (DPO), política de privacidade, termos, RIPD | produção |
| P7 | Tipografia final | 05 |
| P8 | Domínio, SMTP, projeto Coolify de staging | e-mail (02), deploy (15) |
| ~~P9~~ | ~~Executar os 12 testes `db`~~ — executados: 12/12 aprovados | — |
| ~~P10~~ | ~~Build das imagens e `docker compose up`~~ — **resolvido localmente em 24/11/2026** com Docker Desktop (ver `evidencias/2026-11-24-etapa-15-docker.md`); staging no Coolify segue em P32 | — |
| P19 | WAHA: instância própria, autorização institucional, avaliação de termos de uso e validação real (ver `integrations/waha.md`) | canal WhatsApp dos alertas (13) |
| P20 | SMTP real configurado no worker e na API (`MAIL_BACKEND=smtp`); sem canal, alertas ficam pendentes | alertas (13), convites (02) |
| P21 | Detecção de eventos varre as tabelas inteiras a cada 10 min (0,12 s com os dados atuais); com volume nacional, trocar por marca d'água por fonte | desempenho (13) |
| ~~P22~~ | ~~Telas de alertas~~ — resolvido: `/alertas`, `/relatorios`, `/alertas/descadastrar` com E2E real | — |
| P23 | Adaptadores OpenAI e Gemini para o assistente (interface pronta; validar contrato oficial antes) | IA (12) |
| P24 | Busca textual insensível a acento (extensão `unaccent` + configuração de busca própria); hoje "combustivel" não encontra "combustível" | IA (12) |
| P25 | Validação real do provedor Anthropic com chave da organização e autorização para custo (1 pergunta de teste com evidência datada) | IA (12) |
| ~~P26~~ | ~~Telas do assistente IA~~ — resolvido: `/assistente` com E2E real | — |
| ~~P27~~ | ~~Telas SaaS/conta/publicações/portal~~ — resolvido (E2E real somente leitura; ações de impacto em E2E simulado) | — |
| P28 | Exportação assíncrona (> 200 MB) e expurgo pós-encerramento automatizado (junto com P16) | operação |
| P29 | Prazo mínimo de 90 dias antes do expurgo após encerramento é política INICIAL — confirmar com o encarregado/jurídico (P6) | LGPD |
| P30 | Preços dos planos comerciais (hoje nulos = contrato); cobrança permanece manual | comercial |
| P31 | CSP com nonce (remover `'unsafe-inline'` de scripts) via proxy/middleware do Next | segurança (15) |
| P32 | Repetir build das imagens, smoke test e ensaio de restauração NO ambiente de publicação (staging Coolify); medir RTO | operação (15; com P10) |
| P33 | Alertador externo (uptime, disco, falha de backup) ligado às métricas de `/admin/operacao` | operação (15) |
| P34 | Renovar periodicamente digests/SHAs fixados (postgres, Actions) — ex.: Renovate/Dependabot após haver remote | manutenção |
| P35 | Contrato: slug da própria organização, leitura autenticada da logo, listagem de faturas por organização (admin), quem preparou a publicação, listagem de usuários para a plataforma | interface (14) |
| P36 | Decidir se o portal público deve ser indexado por buscadores (hoje `noindex`) | produto |
| P37 | `gosu` da imagem oficial do PostgreSQL com CVEs da stdlib Go (só usado na inicialização): avaliar `user: postgres` no serviço ou imagem própria sem `gosu`; acompanhar novas versões da imagem oficial | segurança (15) |
