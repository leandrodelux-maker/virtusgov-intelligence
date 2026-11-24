# Evidência: validação em Docker (P10), 24/11/2026
**Ambiente:**
- **Docker:** Docker Desktop 29.9.2 sobre WSL 2, com 16 CPUs e cerca de 27 GB de memória para o Docker. Instalado pelo usuário após o reinício.
- **Projeto Compose:** descartável, `virtusgov-verificacao`.
- **`.env`:** próprio, com segredos aleatórios gerados na hora e fora do repositório. `APP_ENV=production`.
- **Override:** só publica a web em `127.0.0.1:3000` para o smoke test.

## Resultados
| Verificação | Resultado |
|---|---|
| `docker compose config` em `compose.yaml`, `compose.prod.yaml` e `compose.prod.yaml + compose.backup.yaml` | Válidos |
| Build das imagens | `api` 230 MB, `web` 293 MB, `backup` 471 MB; todas com saída 0 |
| `compose.prod.yaml` no ar | `postgres`, `api`, `worker` e `web` **saudáveis** pelos healthchecks reais; `migrate` saiu com 0 na migração **0015** |
| Banco em contêiner | RLS forçada em 35 tabelas; só `virtus_backup` com BYPASSRLS |
| Smoke test (`scripts/smoke.sh http://localhost:3000`) | **Aprovado** (11 verificações, CSP ativo) antes e depois do endurecimento das imagens |
| **Defeito real encontrado:** worker sem saída para a internet | O worker só estava na rede `backend` (`internal: true`) e falhava com `gaierror … name resolution`. Corrigido com a rede `saida`, só no worker (E15-6). Depois da correção, a sincronização real do IBGE dentro do contêiner deu `succeeded`: 273 registros (27 UFs e 246 municípios de GO, incluindo Moiporá) |
| Backup em contêiner (`compose.backup.yaml`, imagem de backup) | `.tar.gpg` de 92 KB; migração 0015; 63 tabelas; 1 documento sintético |
| **Restauração em contêiner** (`restore.sh` na imagem de backup, banco novo no mesmo servidor) | **RESTAURAÇÃO VERIFICADA:** 63 tabelas e 625 linhas idênticas; documento com SHA-256 conferido; RLS forçada, políticas e funções SECURITY DEFINER idênticas à origem (35, 118 e 41) |

## Consumo de recursos (`docker stats`)
| Serviço | Em repouso | Sob carga leve* | Limite |
|---|---|---|---|
| api | 136,8 MiB | 140,5 MiB | 1 GiB |
| web | 47,7 MiB | 68,4 MiB | 1 GiB |
| worker | 54,9 MiB | 55,1 MiB | 1 GiB |
| postgres | 77,8 MiB | 79,1 MiB | 3 GiB |
| **Total** | **≈ 317 MiB** | **≈ 343 MiB** | |

\* A carga leve foi de 600 requisições, com 20 concorrentes, nas rotas públicas (prontidão, `/entrar` e um 404 do portal). Por requisição: p50 18 ms, p95 31 ms, p99 34 ms; status 200 ×400 e 404 ×200 (esperado). A vazão observada (9 req/s) **não mede o servidor**: o cliente criava um processo curl por requisição no Windows.

## Varredura de vulnerabilidades (Trivy 0.76.2, HIGH/CRITICAL com correção disponível)
| Imagem | Antes | Causa | Depois |
|---|---|---|---|
| api | 5 HIGH | `urllib3`, `msgpack` e `pkg_resources` vendorizados **no pip da imagem base**, que não é usado em execução | **0** (pip removido) |
| web | 6 HIGH | `undici` e `brace-expansion` **no npm da imagem base**, que não é usado em execução | **0** (npm e corepack removidos) |
| backup | 1 CRITICAL, 14+ HIGH | Binário `gosu` (stdlib Go) da imagem oficial do PostgreSQL, não usado | **0** (`gosu` removido) |
| postgres oficial (produção) | 1 CRITICAL, 25 HIGH | Só `gosu`; os pacotes Debian estão limpos | Pendente: **P37** (o `gosu` roda só na inicialização; mitigação proposta) |

**Scanner de segredos nas imagens:** acusou "gcp-service-account" no SDK anthropic. Conferido: é a docstring literal `{"type": "service_account"}`, um falso positivo. O CI passa a usar `scanners: vuln` nas imagens.

**Segredos no repositório:** foram varridos os arquivos versionados (`git archive HEAD`). **Nenhum segredo encontrado.** O passo foi adicionado ao CI.

## Observações operacionais
- No Git Bash, comandos `docker … run … /caminho` precisam de `MSYS_NO_PATHCONV=1`; sem isso, o caminho é convertido para `C:/Program Files/Git/...`.
- Não validado aqui: HTTPS e proxy do Coolify, que ficam para staging (P32).
