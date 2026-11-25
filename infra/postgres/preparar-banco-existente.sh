#!/bin/sh
# Prepara um PostgreSQL 17 que JÁ EXISTE no servidor (por exemplo, o banco de outros projetos
# no Coolify) para receber o VirtusGov. Job único do compose.coolify.yaml, antes do migrate.
#
# - Cria o banco da aplicação se ele ainda não existir. Nunca apaga nem altera outros bancos.
# - Cria ou atualiza os papéis com infra/postgres/roles.sql (idempotente; senhas reaplicadas).
# - Servidor compartilhado: `virtus_backup` fica SEM login e sem `pg_read_all_data`, que daria
#   leitura aos bancos dos outros projetos. O papel continua existindo porque as migrações
#   concedem privilégios a ele. Até o backup do projeto ser configurado, este banco entra no
#   backup do próprio Coolify (docs/GUIA-DEPLOY.md).
#
# Sem BANCO_ADMIN_USUARIO não faz nada: depois do primeiro deploy, apague as credenciais de
# administrador do recurso no Coolify. Nenhuma senha é impressa.
set -eu

if [ -z "${BANCO_ADMIN_USUARIO:-}" ]; then
  echo "preparar-banco: BANCO_ADMIN_USUARIO vazio; nada a fazer (banco já preparado)."
  exit 0
fi

: "${BANCO_ADMIN_SENHA:?defina BANCO_ADMIN_SENHA}"
: "${BANCO_HOST:?defina BANCO_HOST}"
: "${BANCO_NOME:?defina BANCO_NOME}"
: "${VIRTUS_MIGRATOR_PASSWORD:?senha do virtus_migrator ausente}"
: "${VIRTUS_RUNTIME_PASSWORD:?senha do virtus_runtime ausente}"
: "${VIRTUS_INGESTION_PASSWORD:?senha do virtus_ingestion ausente}"

export PGHOST="$BANCO_HOST" PGPORT="${BANCO_PORTA:-5432}" PGUSER="$BANCO_ADMIN_USUARIO" \
  PGPASSWORD="$BANCO_ADMIN_SENHA" PGCONNECT_TIMEOUT=10 PGAPPNAME=virtusgov-preparar-banco
base_admin="${BANCO_ADMIN_BASE:-postgres}"

consulta() {
  psql -X -v ON_ERROR_STOP=1 -qtA -d "$base_admin" -c "$1"
}

versao_num="$(consulta "SELECT current_setting('server_version_num')")"
versao="$(consulta "SELECT split_part(current_setting('server_version'), ' ', 1)")"
if [ "$versao_num" -lt 170000 ] || [ "$versao_num" -ge 180000 ]; then
  echo "preparar-banco: o servidor é PostgreSQL $versao; o projeto exige PostgreSQL 17." >&2
  exit 1
fi
if [ "$(consulta "SELECT rolsuper FROM pg_roles WHERE rolname = current_user")" != "t" ]; then
  echo "preparar-banco: $PGUSER não é superusuário; ele é necessário para criar os papéis." >&2
  exit 1
fi

# template0: o banco novo não herda extensões ou objetos que outros projetos puseram no template1.
psql -X -v ON_ERROR_STOP=1 -q -d "$base_admin" -v nome="$BANCO_NOME" <<'SQL'
SELECT format('CREATE DATABASE %I WITH TEMPLATE template0 ENCODING ''UTF8''', :'nome')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'nome') \gexec
SQL
echo "preparar-banco: banco $BANCO_NOME pronto (PostgreSQL $versao)."

# Senha descartável: o papel de backup fica sem login logo abaixo.
senha_backup="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
psql -X -v ON_ERROR_STOP=1 -q -o /dev/null -d "$BANCO_NOME" \
  -v migrator_password="$VIRTUS_MIGRATOR_PASSWORD" \
  -v runtime_password="$VIRTUS_RUNTIME_PASSWORD" \
  -v ingestion_password="$VIRTUS_INGESTION_PASSWORD" \
  -v backup_password="$senha_backup" \
  -v dbname="$BANCO_NOME" \
  -f /opt/virtus/roles.sql

psql -X -v ON_ERROR_STOP=1 -q -d "$BANCO_NOME" <<'SQL'
ALTER ROLE virtus_backup NOLOGIN;
REVOKE pg_read_all_data FROM virtus_backup;
SQL
echo "preparar-banco: papéis criados ou atualizados; virtus_backup sem login (servidor compartilhado)."
