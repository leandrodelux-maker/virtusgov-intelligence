#!/usr/bin/env bash
# Restauração VERIFICADA de um backup do VirtusGov num banco NOVO (nunca sobrescreve):
# confere o manifesto SHA-256, exige os papéis (roles.sql), restaura com pg_restore,
# compara as contagens por tabela com as do backup e confere o SHA-256 de cada documento.
#
# Uso: scripts/restore.sh <arquivo .tar.gpg | .tar>
# Variáveis:
#   RESTORE_PGHOST, RESTORE_PGPORT (5432), RESTORE_PGUSER, RESTORE_PGPASSWORD
#                                  servidor de destino (usuário com CREATEDB; superusuário no
#                                  ambiente descartável de teste)
#   RESTORE_DB                     nome do banco NOVO (falha se já existir)
#   RESTORE_DOCUMENTS_DIR          diretório NOVO/vazio para os documentos
#   BACKUP_GPG_PASSPHRASE_FILE     senha de criptografia (para .tar.gpg)
#   PG_BIN                         diretório do pg_restore/psql (opcional)
set -euo pipefail

arquivo="${1:?informe o arquivo de backup}"
: "${RESTORE_PGHOST:?defina RESTORE_PGHOST}"
: "${RESTORE_PGUSER:?defina RESTORE_PGUSER}"
: "${RESTORE_PGPASSWORD:?defina RESTORE_PGPASSWORD}"
: "${RESTORE_DB:?defina RESTORE_DB}"
: "${RESTORE_DOCUMENTS_DIR:?defina RESTORE_DOCUMENTS_DIR}"
export PGHOST="$RESTORE_PGHOST" PGPORT="${RESTORE_PGPORT:-5432}" PGUSER="$RESTORE_PGUSER"
export PGPASSWORD="$RESTORE_PGPASSWORD" PGCLIENTENCODING=UTF8
BIN="${PG_BIN:+$PG_BIN/}"
psqlq() { "${BIN}psql" --no-psqlrc -X -At -v ON_ERROR_STOP=1 "$@"; }

if [ -e "$RESTORE_DOCUMENTS_DIR" ] && [ -n "$(ls -A "$RESTORE_DOCUMENTS_DIR" 2>/dev/null)" ]; then
  echo "ERRO: RESTORE_DOCUMENTS_DIR não está vazio (nada é sobrescrito)." >&2
  exit 2
fi
existe="$(psqlq -d postgres -c "SELECT 1 FROM pg_database WHERE datname = '$RESTORE_DB'")"
if [ "$existe" = "1" ]; then
  echo "ERRO: o banco $RESTORE_DB já existe (a restauração só cria banco novo)." >&2
  exit 2
fi
for papel in virtus_owner virtus_migrator virtus_runtime virtus_ingestion virtus_backup; do
  if [ "$(psqlq -d postgres -c "SELECT 1 FROM pg_roles WHERE rolname = '$papel'")" != "1" ]; then
    echo "ERRO: papel $papel ausente. Aplique infra/postgres/roles.sql antes." >&2
    exit 2
  fi
done

trabalho="$(mktemp -d)"
trap 'rm -rf "$trabalho"' EXIT
umask 077
echo "1/6 abrindo o pacote"
if [[ "$arquivo" == *.gpg ]]; then
  : "${BACKUP_GPG_PASSPHRASE_FILE:?defina BACKUP_GPG_PASSPHRASE_FILE}"
  gpg --batch --quiet --decrypt --passphrase-file "$BACKUP_GPG_PASSPHRASE_FILE" "$arquivo" \
    | tar -C "$trabalho" -xf -
else
  tar -C "$trabalho" -xf "$arquivo"
fi

echo "2/6 conferindo o manifesto SHA-256"
(cd "$trabalho" && sha256sum --quiet -c manifesto.sha256)
cat "$trabalho/info.txt"

echo "3/6 criando o banco $RESTORE_DB e restaurando"
"${BIN}createdb" --no-password --owner virtus_owner "$RESTORE_DB"
"${BIN}pg_restore" --no-password --exit-on-error --dbname "$RESTORE_DB" "$trabalho/banco.dump"

echo "4/6 comparando contagens por tabela"
psqlq -d "$RESTORE_DB" -o "$trabalho/contagens-restauradas.tsv" <<'SQL'
SELECT format('SELECT %L || E''\t'' || count(*) FROM %I.%I', n.nspname || '.' || c.relname,
              n.nspname, c.relname)
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE c.relkind = 'r'
   AND n.nspname IN ('core', 'public_data', 'workspace', 'ingestion', 'audit', 'app_meta')
 ORDER BY 1
\gexec
SQL
# psql no Windows grava CRLF: normaliza antes de comparar (backup e restauração podem ter
# rodado em sistemas diferentes).
for f in contagens.tsv contagens-restauradas.tsv documentos-esperados.tsv; do
  tr -d '\r' < "$trabalho/$f" > "$trabalho/$f.lf" && mv "$trabalho/$f.lf" "$trabalho/$f"
done
if ! diff -u "$trabalho/contagens.tsv" "$trabalho/contagens-restauradas.tsv"; then
  echo "FALHA: contagens divergentes." >&2
  exit 1
fi
tabelas="$(wc -l < "$trabalho/contagens.tsv" | tr -d ' ')"
linhas="$(awk -F'\t' '{s += $2} END {print s + 0}' "$trabalho/contagens.tsv")"
echo "   $tabelas tabelas, $linhas linhas — idênticas ao backup"

echo "5/6 documentos"
mkdir -p "$RESTORE_DOCUMENTS_DIR"
tar -C "$RESTORE_DOCUMENTS_DIR" -xf "$trabalho/documentos.tar"

echo "6/6 conferindo SHA-256 de cada documento registrado no banco"
falhas=0
total=0
while IFS=$'\t' read -r caminho esperado; do
  [ -n "$caminho" ] || continue
  total=$((total + 1))
  if [ ! -f "$RESTORE_DOCUMENTS_DIR/$caminho" ]; then
    echo "   AUSENTE: $caminho" >&2
    falhas=$((falhas + 1))
    continue
  fi
  obtido="$(sha256sum "$RESTORE_DOCUMENTS_DIR/$caminho" | cut -d' ' -f1)"
  if [ "$obtido" != "$esperado" ]; then
    echo "   HASH DIVERGENTE: $caminho" >&2
    falhas=$((falhas + 1))
  fi
done < "$trabalho/documentos-esperados.tsv"
if [ "$falhas" -ne 0 ]; then
  echo "FALHA: $falhas de $total documentos com problema." >&2
  exit 1
fi
echo "RESTAURAÇÃO VERIFICADA: banco $RESTORE_DB ($tabelas tabelas, $linhas linhas) e $total documentos íntegros."
