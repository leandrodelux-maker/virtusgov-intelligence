# Checklist de segurança para entrar em produção (24/11/2026)
Legenda: ✅ feito com evidência · ⏳ pendente · ⛔ **bloqueia** produção.

## Bloqueantes
| Item | Situação | Evidência / pendência |
|---|---|---|
| Chave CGU antiga revogada e nova emitida, guardada só no ambiente | ⛔ | P2 (usuário) |
| Build das imagens e `compose up` no ambiente de publicação; smoke test aprovado em staging com HTTPS | ⛔ | **Local resolvido (P10, 24/11/2026):** 3 imagens construídas, `compose.prod.yaml` no ar com todos os serviços saudáveis, smoke test e backup/restauração **em contêiner** aprovados (`evidencias/2026-11-24-etapa-15-docker.md`). Falta staging no Coolify com HTTPS (P32) |
| Backup externo agendado e **restauração testada no ambiente de destino** | ⛔ | Ensaios aprovados localmente e **em contêiner** (imagem de backup); falta agendar cópia externa e repetir na VPS (P32) |
| Encarregado (DPO), política de privacidade, termos e RIPD | ⛔ | P6 |
| Revisões independentes Codex (02, 04, 06, 09, 12, 15) e Gemini (05, 06, 08, 14) | ⛔ | Encaminhadas em 24/11/2026 (`docs/revisoes/`); aguardando relatórios |
| Remote privado no GitHub e CI rodando verde | ⛔ | B2 / P1 |

## Aplicação
| Item | Situação | Evidência / pendência |
|---|---|---|
| RLS FORCE em todas as tabelas privadas; papel runtime sem BYPASSRLS e sem ser dono | ✅ | Testes A/B (`tests/db`); 34 tabelas FORCE, idênticas após restauração |
| Contexto de organização só do servidor; teste de acesso cruzado em todos os módulos | ✅ | `test_*` de cada etapa (dossiês, alertas, IA, SaaS…) |
| Worker sem acesso ao schema `workspace` | ✅ | `test_migrations_roles.py` |
| Argon2id, sessões opacas com hash, cookie `__Host-`, CSRF, guarda de origem, limitação de tentativas, bloqueio de conta | ✅ | Etapa 02 |
| MFA obrigatório para administradores em staging e produção | ✅ | `mfa_required_for_admins` |
| Uploads: limite, tipo pela assinatura do arquivo, nome sanitizado, sem órfãos | ✅ | Etapas 06 e 14 |
| Antivírus ou sandbox de uploads | ⏳ | P17 |
| Logs JSON redigidos, com `request_id`; log de acesso sem query nem identificadores | ✅ | `test_operacao.py` |
| CSP, HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, sem `X-Powered-By` | ✅ | `next.config.ts`; `scripts/smoke.sh` confere |
| CSP com nonce (sem `'unsafe-inline'` em scripts) | ⏳ | P31 |
| IA: sem ferramentas, host fixo, citações verificadas, sem autorização de despesa, orçamento | ✅ | Etapa 12; provedor real não validado (P25) |
| Limites de plano no banco; portal público com lista branca e aprovação por quatro olhos | ✅ | Etapa 14 |
| Códigos de recuperação de MFA | ⏳ | P11 |
| Limpeza periódica de sessões, limites de tentativa e convites | ⏳ | P12 |

## Infraestrutura
| Item | Situação | Evidência / pendência |
|---|---|---|
| PostgreSQL sem porta publicada; rede `backend` interna; acesso administrativo só por túnel SSH ou VPN | ✅ | `compose.prod.yaml` |
| Imagens com tag fixa e postgres fixado por digest | ✅ | Digest de 24/11/2026 (`evidencias/2026-11-24-etapa-15-operacao.md`); renovar periodicamente |
| Contêineres sem root, `cap_drop: ALL`, `no-new-privileges`; API e worker com sistema de arquivos somente leitura | ✅ | `compose.prod.yaml` |
| Healthchecks reais (prontidão com banco e armazenamento; heartbeat do worker) | ✅ | `compose.prod.yaml`, `/saude/pronto` |
| Limites de memória (PostgreSQL 3 GB, demais 1 GB) e ajuste inicial do PostgreSQL | ✅ | Hipótese do piloto: medir (OPERACAO.md) |
| Scan de imagens (Trivy) e de dependências (`pip-audit`, `pnpm audit`) no CI | ✅ | Trivy 0.76.2 executado localmente: api, web e backup **sem HIGH/CRITICAL corrigíveis** após remover pip/npm/gosu das imagens finais; `ci.yml` ainda não executado no GitHub (B2) |
| Imagem oficial do PostgreSQL: `gosu` com CVEs da stdlib Go (1 CRITICAL, 25 HIGH; pacotes Debian limpos) | ⏳ | P37 — `gosu` só roda na inicialização (troca root→postgres, sem rede); mitigação proposta: `user: postgres` no serviço ou imagem própria sem `gosu`, validar em staging |
| Worker com saída para a internet só por rede dedicada (`saida`); banco apenas na rede interna | ✅ | Defeito real encontrado em contêiner (worker sem DNS/saída) e corrigido; sincronização IBGE real dentro do contêiner |
| Segredos exclusivos por ambiente; rotação documentada | ✅ | `runbooks/incidentes.md` |
| SMTP real configurado | ⏳ | P8/P20 |
| Monitoramento com alertas externos (uptime e disco) | ⏳ | Métricas expostas (`/admin/operacao`); falta configurar o alertador |
