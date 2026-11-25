#!/usr/bin/env bash
# Backup do VirtusGov: banco (pg_dump -Fc com o papel virtus_backup), documentos privados,
# contagens por tabela, hashes esperados dos documentos e manifesto SHA-256, empacotados e
# CRIPTOGRAFADOS (gpg AES-256). Retenção: 7 diários, 4 semanais (domingo), 6 mensais (dia 1).
#
# Um backup local NÃO é backup externo: copie o arquivo .tar.gpg para fora da VPS
# (ex.: rclone/rsync no host) — ver docs/runbooks/backup-e-restauracao.md.
#
# Variáveis:
#   PGHOST, PGPORT (5432), PGDATABASE               conexão com o banco
#   BACKUP_PGUSER (virtus_backup), BACKUP_PGPASSWORD credencial de backup (BYPASSRLS, leitura)
#   DOCUMENTS_DIR                                   volume de documentos (somente leitura)
#   BACKUP_DIR                                      destino (diario/, semanal/, mensal/)
#   BACKUP_GPG_PASSPHRASE_FILE                      arquivo com a senha de criptografia
#   BACKUP_ALLOW_UNENCRYPTED=1                      SÓ para teste local (gera .tar aberto)
#   PG_BIN                                          diretório do pg_dump/psql (opcional)
set -euo pipefail

: "${PGHOST:?defina PGHOST}"
: "${PGDATABASE:?defina PGDATABASE}"
: "${BACKUP_PGPASSWORD:?defina BACKUP_PGPASSWORD}"
: "${DOCUMENTS_DIR:?defina DOCUMENTS_DIR}"
: "${BACKUP_DIR:?defina BACKUP_DIR}"
export PGPORT="${PGPORT:-5432}"
export PGUSER="${BACKUP_PGUSER:-virtus_backup}"
export PGPASSWORD="$BACKUP_PGPASSWORD"
export PGCLIENTENCODING=UTF8
BIN="${PG_BIN:+$PG_BIN/}"
CRIPTOGRAFAR=1
if [ -z "${BACKUP_GPG_PASSPHRASE_FILE:-}" ]; then
  if [ "${BACKUP_ALLOW_UNENCRYPTED:-0}" = "1" ]; then
    CRIPTOGRAFAR=0
    echo "AVISO: backup SEM criptografia (BACKUP_ALLOW_UNENCRYPTED=1) — só para teste local." >&2
  else
    echo "ERRO: defina BACKUP_GPG_PASSPHRASE_FILE (backups são sempre criptografados)." >&2
    exit 2
  fi
fi
[ -d "$DOCUMENTS_DIR" ] || { echo "ERRO: DOCUMENTS_DIR inexistente: $DOCUMENTS_DIR" >&2; exit 2; }

carimbo="$(date -u +%Y%m%dT%H%M%SZ)"
trabalho="$(mktemp -d)"
trap 'rm -rf "$trabalho"' EXIT
umask 077

echo "1/5 banco (pg_dump -Fc)"
"${BIN}pg_dump" --format=custom --no-password --file "$trabalho/banco.dump"

echo "2/5 contagens por tabela e hashes esperados dos documentos"
"${BIN}psql" --no-psqlrc -X -At -v ON_ERROR_STOP=1 -o "$trabalho/contagens.tsv" <<'SQL'
SELECT format('SELECT %L || E''\t'' || count(*) FROM %I.%I', n.nspname || '.' || c.relname,
              n.nspname, c.relname)
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind = 'r'
   AND n.nspname IN ('core', 'public_data', 'workspace', 'ingestion', 'audit', 'app_meta')
 ORDER BY 1
\gexec
SQL
"${BIN}psql" --no-psqlrc -X -At -v ON_ERROR_STOP=1 -F $'\t' -o "$trabalho/documentos-esperados.tsv" -c "
  SELECT organization_id || '/' || storage_key, encode(sha256, 'hex')
    FROM workspace.document_versions
  UNION ALL
  SELECT organization_id || '/' || logo_storage_key, encode(logo_sha256, 'hex')
    FROM core.organization_branding WHERE logo_storage_key IS NOT NULL
  ORDER BY 1"
revisao="$("${BIN}psql" --no-psqlrc -X -At -c "SELECT version_num FROM app_meta.alembic_version")"

echo "3/5 documentos privados"
tar -C "$DOCUMENTS_DIR" -cf "$trabalho/documentos.tar" .

echo "4/5 manifesto"
{
  echo "carimbo_utc=$carimbo"
  echo "banco=$PGDATABASE"
  echo "migracao=$revisao"
  echo "pg_dump=$("${BIN}pg_dump" --version)"
} > "$trabalho/info.txt"
(cd "$trabalho" && sha256sum banco.dump documentos.tar contagens.tsv documentos-esperados.tsv \
  info.txt > manifesto.sha256)

echo "5/5 pacote e retenção"
mkdir -p "$BACKUP_DIR/diario" "$BACKUP_DIR/semanal" "$BACKUP_DIR/mensal"
if [ "$CRIPTOGRAFAR" = "1" ]; then
  destino="$BACKUP_DIR/diario/virtusgov-$carimbo.tar.gpg"
  tar -C "$trabalho" -cf - . | gpg --batch --yes --quiet --symmetric --cipher-algo AES256 \
    --passphrase-file "$BACKUP_GPG_PASSPHRASE_FILE" --output "$destino"
else
  destino="$BACKUP_DIR/diario/virtusgov-$carimbo.tar"
  tar -C "$trabalho" -cf "$destino" .
fi
sha256sum "$destino" > "$destino.sha256"

# Retenção por cópia (semanal no domingo, mensal no dia 1) e poda dos mais antigos.
if [ "$(date -u +%u)" = "7" ]; then cp "$destino" "$destino.sha256" "$BACKUP_DIR/semanal/"; fi
if [ "$(date -u +%d)" = "01" ]; then cp "$destino" "$destino.sha256" "$BACKUP_DIR/mensal/"; fi
podar() {
  local dir="$1" manter="$2"
  # shellcheck disable=SC2012 # nomes controlados (carimbo UTC): ordem lexicográfica = cronológica
  # `|| true`: pasta vazia não é erro (com pipefail, grep sem resultado encerraria o script).
  { ls -1 "$dir" 2>/dev/null || true; } | { grep -E '^virtusgov-[0-9TZ]+\.tar(\.gpg)?$' || true; } \
    | sort -r | tail -n +"$((manter + 1))" | while read -r antigo; do
        rm -f "$dir/$antigo" "$dir/$antigo.sha256"
      done
}
podar "$BACKUP_DIR/diario" 7
podar "$BACKUP_DIR/semanal" 4
podar "$BACKUP_DIR/mensal" 6

tabelas="$(wc -l < "$trabalho/contagens.tsv" | tr -d ' ')"
documentos="$(wc -l < "$trabalho/documentos-esperados.tsv" | tr -d ' ')"
echo "OK: $destino (migração $revisao; $tabelas tabelas; $documentos documentos)"
echo "LEMBRETE: copie para destino EXTERNO à VPS e teste a restauração periodicamente."
