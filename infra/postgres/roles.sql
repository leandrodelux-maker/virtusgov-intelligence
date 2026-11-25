-- Bootstrap de papéis do VirtusGov (idempotente). Executado UMA vez por superusuário.
-- Variáveis psql obrigatórias: migrator_password, runtime_password, ingestion_password,
-- backup_password, dbname. Usado por infra/postgres/init/10-roles.sh,
-- infra/postgres/preparar-banco-existente.sh e pelos testes `db`.
-- Senhas passam por GUC de sessão e são aplicadas com format('%L'); nunca concatenadas.
-- A consulta abaixo devolve só booleanos: devolver o próprio set_config imprimiria as senhas
-- na saída do psql, que vai para os logs do contêiner.

SELECT set_config('virtus.pw_migrator', :'migrator_password', false) IS NULL AS pw_migrator_nulo,
       set_config('virtus.pw_runtime', :'runtime_password', false) IS NULL AS pw_runtime_nulo,
       set_config('virtus.pw_ingestion', :'ingestion_password', false) IS NULL AS pw_ingestion_nulo,
       set_config('virtus.pw_backup', :'backup_password', false) IS NULL AS pw_backup_nulo,
       set_config('virtus.dbname', :'dbname', false) IS NULL AS dbname_nulo;

DO $$
DECLARE
  r record;
  pw text;
  verb text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'virtus_owner') THEN
    CREATE ROLE virtus_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;

  FOR r IN
    SELECT * FROM (VALUES
      ('virtus_migrator',  'virtus.pw_migrator',  'NOBYPASSRLS'),
      ('virtus_runtime',   'virtus.pw_runtime',   'NOBYPASSRLS'),
      ('virtus_ingestion', 'virtus.pw_ingestion', 'NOBYPASSRLS'),
      -- pg_dump exige ler linhas protegidas por FORCE RLS: o papel de backup é somente leitura.
      ('virtus_backup',    'virtus.pw_backup',    'BYPASSRLS')
    ) AS t(name, guc, rls)
  LOOP
    pw := current_setting(r.guc);
    IF pw IS NULL OR length(pw) < 16 THEN
      RAISE EXCEPTION 'senha do papel % ausente ou com menos de 16 caracteres', r.name;
    END IF;
    verb := CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r.name)
                 THEN 'ALTER' ELSE 'CREATE' END;
    EXECUTE format(
      '%s ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION %s PASSWORD %L',
      verb, r.name, r.rls, pw);
  END LOOP;

  GRANT virtus_owner TO virtus_migrator;
  GRANT pg_read_all_data TO virtus_backup;

  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_setting('virtus.dbname'));
  EXECUTE format(
    'GRANT CONNECT ON DATABASE %I TO virtus_migrator, virtus_runtime, virtus_ingestion, virtus_backup',
    current_setting('virtus.dbname'));
  EXECUTE format('GRANT CREATE ON DATABASE %I TO virtus_owner', current_setting('virtus.dbname'));
END
$$;

REVOKE ALL ON SCHEMA public FROM PUBLIC;

SELECT set_config('virtus.pw_migrator', '', false),
       set_config('virtus.pw_runtime', '', false),
       set_config('virtus.pw_ingestion', '', false),
       set_config('virtus.pw_backup', '', false);
