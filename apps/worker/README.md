# Worker de sincronização

O worker **não tem código próprio aqui**: roda da mesma imagem e do mesmo pacote Python da API
(`apps/api`, pacote `virtusgov`), com outro comando (ADR 0001, D4):

```bash
python -m virtusgov.worker          # no container
uv run python -m virtusgov.worker   # local, a partir de apps/api
```

- Conecta como `virtus_ingestion` via `INGESTION_DATABASE_URL`.
- Fila: `ingestion.jobs` com `FOR UPDATE SKIP LOCKED`, lease, fencing por `locked_by`,
  backoff exponencial com jitter e dead letter (`virtusgov/queue/jobs.py`).
- Scheduler: instância única por `pg_try_advisory_lock` (`virtusgov/queue/scheduler.py`).
- Handlers são registrados por tipo com `@register("fonte.tarefa")` (etapa 03 em diante).
