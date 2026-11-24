# Evidência — etapa 15 (operação), 24/11/2026

## Referências oficiais consultadas
| Item | Fonte | Resultado |
|---|---|---|
| Digest do PostgreSQL | API do Docker Hub, `library/postgres`, tag `17.12-trixie` | Índice `sha256:cdbfb3de010ef603c29f10a5dfc79e023f66ad662ec6fddcda7130afe5d65e7b` (atualizado em 24/11/2026; amd64 `sha256:e711be2c…`, arm64 `sha256:e6bb6bb7…`). Renovar periodicamente, porque a imagem recebe atualizações do sistema base. |
| Actions fixadas por SHA | API do GitHub, `commits/<tag>` | `docker/login-action` v4.8.0 `8aa5831f…`; `docker/setup-buildx-action` v4.4.1 `f87e5991…`; `docker/build-push-action` v7.4.0 `c3c9e263…`; `aquasecurity/trivy-action` v0.36.0 `ed142fd0…` |
| Coolify: Docker Compose | coolify.io/docs/applications/builds/docker-compose | Domínio por `SERVICE_URL_<SERVIÇO>_<PORTA>`; healthchecks do próprio compose; `exclude_from_hc` para jobs pontuais; volumes declarados no compose |
| Coolify: deploy por API | coolify.io/docs/core/automation/deploy-webhooks e api/permissions | `POST /api/v1/deploy` com `Authorization: Bearer`, corpo `{"uuid","force"}`; token precisa da permissão `deploy` |

## Ensaio de backup e restauração (ambiente descartável)
**Comandos** (Git Bash; ferramentas do PostgreSQL 17.12 portátil; senha gpg aleatória no scratchpad):
1. `scripts/backup.sh`, com o papel `virtus_backup`, do banco de dev na porta 54317. Resultado: `.tar.gpg` de 1,08 MB; migração 0014; 63 tabelas; 2 documentos.
2. `scripts/restore.sh` para um banco **novo** no cluster de testes (54318).

**Resultado:**

```
RESTAURAÇÃO VERIFICADA: banco virtus_restauracao_20261124b (63 tabelas, 15039 linhas) e 2 documentos íntegros.
```

| Métrica de segurança | Origem | Restaurado |
|---|---|---|
| Tabelas com RLS FORCE (`core` e `workspace`) | 34 | 34 |
| Políticas | 118 | 118 |
| Funções SECURITY DEFINER | 40 | 40 |

**Proteções verificadas:**
- banco já existente é recusado: "a restauração só cria banco novo";
- senha gpg errada aborta com código 2.

**Defeitos encontrados e corrigidos durante o ensaio:**
1. A poda da retenção encerrava o script, sob `pipefail`, quando as pastas semanal e mensal estavam vazias. O `grep` sem resultado sai com 1.
2. O psql no Windows grava CRLF, e a comparação dos hashes falhava. A comparação agora normaliza as linhas.

Os bancos de ensaio foram descartados depois da verificação.

## O que não foi executado aqui
- Build das imagens e `docker compose up` (sem Docker nesta máquina; P10).
- `shellcheck`, que não está instalado aqui; roda no CI.
- CI no GitHub (sem remote; B2).
- Deploy em VPS, porque não foi autorizado.
