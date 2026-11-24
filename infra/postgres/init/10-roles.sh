#!/bin/sh
# Executado pelo entrypoint oficial do postgres somente na criação do volume (initdb).
set -eu

: "${VIRTUS_MIGRATOR_PASSWORD:?defina VIRTUS_MIGRATOR_PASSWORD}"
: "${VIRTUS_RUNTIME_PASSWORD:?defina VIRTUS_RUNTIME_PASSWORD}"
: "${VIRTUS_INGESTION_PASSWORD:?defina VIRTUS_INGESTION_PASSWORD}"
: "${VIRTUS_BACKUP_PASSWORD:?defina VIRTUS_BACKUP_PASSWORD}"

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v migrator_password="$VIRTUS_MIGRATOR_PASSWORD" \
  -v runtime_password="$VIRTUS_RUNTIME_PASSWORD" \
  -v ingestion_password="$VIRTUS_INGESTION_PASSWORD" \
  -v backup_password="$VIRTUS_BACKUP_PASSWORD" \
  -v dbname="$POSTGRES_DB" \
  -f /opt/virtus/roles.sql
