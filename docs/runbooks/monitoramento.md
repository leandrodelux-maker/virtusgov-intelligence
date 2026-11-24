# Runbook — monitoramento

## Fontes de sinal
| Sinal | Onde | Limite sugerido de alerta |
|---|---|---|
| Saúde | healthchecks do compose: `api` (`/saude/pronto`), `worker` (arquivo de vida), `web`, `postgres` | contêiner `unhealthy` por mais de 2 min |
| Fila de jobs | `GET /api/v1/admin/operacao` → `banco.fila`, `fila_mais_antiga_segundos`, `leases_vencidos` | job na fila há mais de 30 min; lease vencido por mais de 10 min |
| Falhas | `dead_letters_7d`; `fontes[].falhas_24h`, `ultima_ok` | qualquer dead letter; mais de 2 falhas em 24 h; fonte sem sucesso além da periodicidade esperada |
| Alertas | `banco.alertas` (status do outbox) | `falhou` > 0; `pendente` crescendo sem canal configurado (P20) |
| Custo de IA | `banco.ia_gasto_mes_usd` (e, por organização, `/ia/configuracao`) | 80% do orçamento |
| Latência | `processo_api.p95_ms` (janela do processo) e logs `event=requisicao` com `duracao_ms` | p95 acima de 1.500 ms em consultas |
| Tamanho | `banco.banco_bytes`, `maiores_tabelas`; disco do host (`df -h`) | crescimento anormal; disco acima de 80% |
| PostgreSQL | logs de queries acima de 1 s (`log_min_duration_statement=1000`) e espera de lock (`log_lock_waits`) | recorrência |
| Memória | `docker stats` / Coolify | uso acima de 85% do limite; OOM |

## Logs
- **Formato:** JSON estruturado (structlog), com `request_id` em todas as linhas de uma requisição; o mesmo ID volta no cabeçalho `X-Request-Id`.
- **Log de acesso** (`event=requisicao`):
  - registra método, rota **anonimizada** (identificadores viram `{id}`/`{n}`), status e `duracao_ms`;
  - não registra query string nem corpo.
- **Redação:** chaves sensíveis (senha, token, cookie, authorization, chaves de API) são mascaradas pelo processador `redact`. Erros de entrega e de provedor registram só a classe do erro.
- **Rotação:** `json-file` com 10 MB × 5 por contêiner. Para centralizar, use o *log drain* do Coolify.

## Rotina diária, ou pelo alerta
1. Consulte `GET /api/v1/admin/operacao` (admin da plataforma com MFA).
2. Confira o log do backup e a cópia externa.
3. **Manutenção diária do worker (`event=manutencao_concluida`):**
   - `falhas` deve ser 0;
   - acompanhe `orfaos_encontrados`;
   - `exportacoes_expiradas` e `arquivos_expurgados` mostram o expurgo por retenção.
4. **Fila de e-mail:** `email_fila_falha` repetido indica SMTP fora do ar. As mensagens ficam pendentes e são reenviadas com backoff por até 8 tentativas.
5. Fonte com falha: veja `ingestion.sync_runs.error`, que mostra só a classe e o código. Respeite o `Retry-After` e não contorne bloqueios.
