# Runbook — backup e restauração
**Objetivos iniciais (OPERACAO.md):**
- **RPO:** 24 h.
- **RTO:** a medir no primeiro ensaio em staging.
- **Retenção:** 7 backups diários, 4 semanais e 6 mensais.

**Um backup na própria VPS não é backup externo.**

## O que o backup contém (`scripts/backup.sh`)
- `banco.dump`: gerado por `pg_dump -Fc` com o papel `virtus_backup`, que tem leitura de todos os dados e ignora a RLS, sem DDL.
- `documentos.tar`: o volume `documents` (documentos dos dossiês e logos).
- `contagens.tsv`: linhas por tabela.
- `documentos-esperados.tsv`: o caminho e o SHA-256 que o banco registra para cada arquivo.
- `info.txt`: carimbo UTC, versão da migração e versão do `pg_dump`.
- `manifesto.sha256`: hash de todos os itens acima.
- O pacote vai **criptografado** com gpg AES-256 (`.tar.gpg`). Sem senha de criptografia, o script se recusa a rodar.

## Agendar (VPS)
1. Guarde a senha de criptografia **fora da VPS**, num cofre da equipe, e também num arquivo na VPS: `/etc/virtusgov/backup-passphrase` com permissão `0400`, pertencente ao root.
2. Configure o cron diário no host, na pasta do projeto:
   ```sh
   15 3 * * * cd /srv/virtusgov && docker compose -f compose.prod.yaml -f compose.backup.yaml run --rm backup >> /var/log/virtusgov-backup.log 2>&1
   ```
   Defina `VIRTUS_BACKUP_IMAGE`, `BACKUP_HOST_DIR=/var/backups/virtusgov` e `BACKUP_PASSPHRASE_HOST_FILE=/etc/virtusgov/backup-passphrase`.

   No Coolify, os nomes dos volumes recebem um prefixo do recurso. Confira o nome real com `docker volume ls` e ajuste o overlay, ou use uma *Scheduled Task* do Coolify. Valide em staging.
3. Copie os backups para **destino externo** (rclone ou rsync para um bucket ou servidor de outra organização) logo depois do backup.
4. Gere um alerta se o backup falhar ou se o espaço livre ficar abaixo de 20%, verificando o log e `df -h`.

## Restaurar (`scripts/restore.sh`)
O script **só cria banco novo e só grava em diretório vazio**; ele nunca sobrescreve dados. Na ordem:
1. Confere o manifesto SHA-256 e exige os papéis (`infra/postgres/roles.sql` aplicado antes).
2. Executa `createdb` e `pg_restore --exit-on-error`, preservando donos, GRANTs, RLS e funções.
3. Compara as contagens por tabela com as do backup.
4. Extrai os documentos e confere o SHA-256 de **cada** arquivo registrado no banco.

Exemplo de ensaio num servidor descartável:
```sh
RESTORE_PGHOST=127.0.0.1 RESTORE_PGPORT=5432 RESTORE_PGUSER=postgres RESTORE_PGPASSWORD=... \
RESTORE_DB=virtus_restauracao_$(date +%Y%m%d) RESTORE_DOCUMENTS_DIR=/tmp/docs-restaurados \
BACKUP_GPG_PASSPHRASE_FILE=/caminho/senha scripts/restore.sh virtusgov-AAAAMMDDTHHMMSSZ.tar.gpg
```
O resultado esperado é a linha `RESTAURAÇÃO VERIFICADA: ...`.

### Recuperação de desastre em produção
1. Suba um PostgreSQL 17 novo e aplique `roles.sql` com senhas novas.
2. Restaure com `RESTORE_DB=<POSTGRES_DB>`, num servidor sem o banco antigo.
3. Copie os documentos restaurados para o volume `documents`.
4. Reaplique os GRANTs de banco do `roles.sql`. O `CONNECT` no banco não vem no dump.
5. Rode `alembic current` e confira a versão contra o `info.txt` do backup.
6. Suba `api`, `worker` e `web` e rode `scripts/smoke.sh`.

## Evidência do ensaio (24/11/2026, ambiente descartável)
Origem: banco de dev real, PostgreSQL 17.12. Destino: banco novo no cluster de testes. Resultados:
- 63 tabelas e 15.039 linhas idênticas;
- 2 documentos com SHA-256 conferido;
- RLS FORCE (34 tabelas), 118 políticas e 40 funções SECURITY DEFINER idênticas à origem;
- proteções confirmadas: banco já existente é recusado e senha errada aborta.

Defeitos encontrados e corrigidos durante o ensaio:
- a poda da retenção quebrava com `pipefail` quando as pastas estavam vazias;
- o CRLF do psql no Windows atrapalhava a comparação.

Detalhes em `docs/evidencias/2026-11-24-etapa-15-operacao.md`.
