# Evidência — Coolify com banco existente (24/11/2026)
Branch `coolify-banco-existente`, a partir da `etapa-16` (`410f05e`). Pedido do usuário: enviar só a aplicação ao Coolify, usando o PostgreSQL que já atende outros projetos no servidor.

## O que foi feito
- **`compose.coolify.yaml`:** a aplicação sem banco.
  - O Coolify compila as imagens a partir do repositório.
  - As senhas e chaves vêm das variáveis geradas pelo Coolify (`SERVICE_PASSWORD_64_*`, `SERVICE_REALBASE64_32_MFA`).
  - Os serviços que falam com o banco entram na rede externa do Coolify (`BANCO_REDE`, padrão `coolify`), com prefixo `virtus-`. A `web` fica fora dessa rede.
- **`infra/postgres/preparar-banco-existente.sh` + `infra/docker/preparar-banco.Dockerfile`:** job único que roda antes do migrate.
  - Cria o banco a partir do `template0`.
  - Aplica o `roles.sql`.
  - Deixa o `virtus_backup` sem login e sem `pg_read_all_data`.
  - Recusa um servidor que não seja PostgreSQL 17 e um usuário que não seja superusuário.
- **Documentação:** seção nova no `docs/GUIA-DEPLOY.md`.

Documentação oficial do Coolify consultada em 24/11/2026:
- `applications/builds/docker-compose`:
  - `build:` em compose vindo do Git;
  - domínio com porta interna;
  - `exclude_from_hc`;
  - variáveis `SERVICE_*`;
  - redes `external`/`name:` e nomes de rede com variável;
- `core/networking-in-coolify`: rede de destino `coolify`;
- `databases`: URL interna dos bancos.

## Defeitos encontrados e corrigidos
| Defeito | Efeito | Correção |
|---|---|---|
| `roles.sql` começava com `SELECT set_config(..., senha)` | O psql imprimia as **senhas dos papéis** na saída: logs do contêiner `postgres` na primeira inicialização (`10-roles.sh`). Reproduzido com senhas fictícias | A consulta devolve só booleanos (`... IS NULL`) |
| `apps/web/public` não existe num clone limpo da `etapa-16` (o `877ac24` removeu o último arquivo) | **Build da imagem web falha** no Coolify e no workflow de deploy (`"/repo/apps/web/public": not found`) | `mkdir -p apps/web/public` no `web.Dockerfile` |
| `COPY --chmod=0444` criava `/opt/virtus` com modo `0444` | Job sem permissão de ler o próprio script | Pasta criada antes com `install -d -m 0755` |
| `compose.prod.yaml` não repassava `OPENAI_API_KEY` nem `GEMINI_API_KEY` | Com `IA_PROVEDOR=openai` ou `gemini`, a chave nunca chegava à API | Variáveis acrescentadas |
| Shellcheck (v0.10.0): diretiva inválida em `backup.sh` (SC1125) e avisos SC2015 em `smoke.sh` | O passo de shellcheck do CI falharia quando o CI rodar (B2) | Diretiva corrigida; SC2015 desativado com justificativa (o `ok` nunca falha) |

## Simulação local (Docker 29.9.2)
- **Montagem:**
  - rede `coolify-sim` no papel da rede `coolify`;
  - PostgreSQL 17.12 "existente" com superusuário próprio e um banco `outro_projeto` contendo uma tabela com uma linha;
  - segredos aleatórios num arquivo temporário, apagado ao final;
  - deploy com `compose.coolify.yaml` (sem as linhas `exclude_from_hc`) e a web publicada em `127.0.0.1:3100`.
- **Resultados:**
  - `virtus-preparar-banco` e `virtus-migrate` saíram com código 0; `virtus-api`, `virtus-worker` e `web` ficaram saudáveis;
  - banco na revisão `0024`, a última do código;
  - `scripts/smoke.sh http://127.0.0.1:3100`: **SMOKE TEST APROVADO** (11 verificações);
  - **segredos nos logs** de todos os contêineres, do banco existente e do log de subida: **0 ocorrências** para cada um dos 6 segredos;
  - **isolamento:**
    - `virtus_runtime` e `virtus_migrator` lendo `outro_projeto.clientes` → `permission denied`;
    - login do `virtus_backup` → `not permitted to log in`;
    - nenhum papel `virtus_*` com `pg_read_all_data`, superusuário ou (exceto o backup sem login) BYPASSRLS;
    - `outro_projeto` intacto (1 linha);
  - **segunda execução do job:** sucesso; a API continuou respondendo 200;
  - **sem `BANCO_ADMIN_USUARIO`:** "nada a fazer";
  - **com usuário sem superusuário:** recusado (código 1, mensagem clara).
- **Validações estáticas:**
  - `docker compose config` dos quatro arranjos do CI (prod, prod+backup, prod+antivírus, coolify) OK;
  - shellcheck sem apontamentos nos 5 scripts.
- **Testes:** `pytest tests/db/test_migrations_roles.py tests/unit/test_migration_sql.py` → **12 passed**, nenhum pulado, contra o PostgreSQL 17.12 de teste.
- **Limpeza:** contêineres, volumes, imagens, banco simulado e rede removidos.

## Não validado (depende do Coolify real)
- Geração das variáveis `SERVICE_*` e o domínio com HTTPS.
- Entrada dos serviços na rede `coolify` do servidor e o efeito de `exclude_from_hc` no indicador de saúde. Estão na documentação oficial, mas não foram executados num Coolify.
- Memória real na VPS.
