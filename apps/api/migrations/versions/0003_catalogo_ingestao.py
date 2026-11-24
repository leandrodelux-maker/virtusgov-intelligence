"""catálogo de fontes, registros brutos versionados, territórios, beneficiários e execuções

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-24

Dados oficiais compartilhados ficam em `public_data` (sem RLS de tenant): leitura pelo runtime,
escrita só pelo papel `virtus_ingestion`. Vínculos privados (organização ↔ municípios) ficam
em `core` com RLS FORCE.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ME = "(SELECT core.current_user_id())"
ORG = "(SELECT core.current_org_id())"
MEMBER_ROLE = "(SELECT core.current_member_role())"
ADMIN = "(SELECT core.is_platform_admin())"

UPGRADE = [
    """
    CREATE TABLE public_data.sources (
        id                    uuid PRIMARY KEY,
        code                  text NOT NULL UNIQUE CHECK (code ~ '^[a-z][a-z0-9_.]{2,60}$'),
        name                  text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 200),
        publisher             text NOT NULL,
        docs_url              text NOT NULL CHECK (docs_url ~ '^https://'),
        base_url              text CHECK (base_url ~ '^https://'),
        auth                  text NOT NULL
                              CHECK (auth IN ('nenhuma', 'chave_api', 'importacao_manual',
                                              'a_confirmar')),
        status                text NOT NULL DEFAULT 'nao_verificado'
                              CHECK (status IN ('ativo', 'desativado', 'nao_verificado')),
        contract_doc          text,
        contract_verified_at  timestamptz,
        min_interval_ms       integer NOT NULL DEFAULT 1000 CHECK (min_interval_ms >= 100),
        notes                 text,
        created_at            timestamptz NOT NULL DEFAULT now(),
        updated_at            timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT sources_active_requires_contract
            CHECK (status <> 'ativo' OR (contract_verified_at IS NOT NULL
                                         AND contract_doc IS NOT NULL))
    )
    """,
    """
    CREATE TABLE ingestion.sync_runs (
        id                 uuid PRIMARY KEY,
        source_id          uuid NOT NULL REFERENCES public_data.sources (id),
        dataset            text NOT NULL CHECK (dataset ~ '^[a-z][a-z0-9_.]{1,60}$'),
        job_id             uuid REFERENCES ingestion.jobs (id) ON DELETE SET NULL,
        status             text NOT NULL DEFAULT 'em_execucao'
                           CHECK (status IN ('em_execucao', 'sucesso', 'falha', 'parcial')),
        triggered_by       uuid,
        started_at         timestamptz NOT NULL DEFAULT now(),
        finished_at        timestamptz,
        records_seen       integer NOT NULL DEFAULT 0,
        records_new        integer NOT NULL DEFAULT 0,
        records_changed    integer NOT NULL DEFAULT 0,
        records_unchanged  integer NOT NULL DEFAULT 0,
        error              text CHECK (length(error) <= 2000)
    )
    """,
    "CREATE INDEX sync_runs_source_idx ON ingestion.sync_runs (source_id, started_at DESC)",
    """
    CREATE TABLE ingestion.checkpoints (
        source_id   uuid NOT NULL REFERENCES public_data.sources (id),
        dataset     text NOT NULL,
        scope       text NOT NULL DEFAULT '*' CHECK (length(scope) <= 200),
        cursor      jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(cursor) = 'object'),
        updated_at  timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (source_id, dataset, scope)
    )
    """,
    """
    CREATE TABLE public_data.source_records (
        id              uuid PRIMARY KEY,
        source_id       uuid NOT NULL REFERENCES public_data.sources (id),
        dataset         text NOT NULL CHECK (dataset ~ '^[a-z][a-z0-9_.]{1,60}$'),
        external_key    text NOT NULL CHECK (length(external_key) BETWEEN 1 AND 300),
        version         integer NOT NULL CHECK (version >= 1),
        payload         jsonb NOT NULL,
        payload_hash    bytea NOT NULL CHECK (length(payload_hash) = 32),
        fetched_at      timestamptz NOT NULL,
        reference_date  date,
        sync_run_id     uuid REFERENCES ingestion.sync_runs (id) ON DELETE SET NULL,
        superseded_at   timestamptz,
        UNIQUE (source_id, dataset, external_key, version)
    )
    """,
    # Só um registro corrente por chave natural (os anteriores ficam como histórico).
    """
    CREATE UNIQUE INDEX source_records_current_uq
        ON public_data.source_records (source_id, dataset, external_key)
        WHERE superseded_at IS NULL
    """,
    """
    CREATE TABLE public_data.states (
        code              text PRIMARY KEY CHECK (code ~ '^[0-9]{2}$'),
        acronym           text NOT NULL UNIQUE CHECK (acronym ~ '^[A-Z]{2}$'),
        name              text NOT NULL,
        region_code       text NOT NULL,
        region_acronym    text NOT NULL,
        region_name       text NOT NULL,
        source_record_id  uuid REFERENCES public_data.source_records (id),
        updated_at        timestamptz NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE public_data.municipalities (
        code_ibge                 text PRIMARY KEY CHECK (code_ibge ~ '^[0-9]{7}$'),
        name                      text NOT NULL,
        name_normalized           text NOT NULL,
        state_code                text NOT NULL REFERENCES public_data.states (code),
        microregion_code          text,
        microregion_name          text,
        mesoregion_code           text,
        mesoregion_name           text,
        immediate_region_code     text,
        immediate_region_name     text,
        intermediate_region_code  text,
        intermediate_region_name  text,
        source_record_id          uuid REFERENCES public_data.source_records (id),
        updated_at                timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT municipalities_code_matches_state CHECK (left(code_ibge, 2) = state_code)
    )
    """,
    "CREATE INDEX municipalities_state_name_idx ON public_data.municipalities "
    "(state_code, name_normalized)",
    """
    CREATE TABLE public_data.beneficiaries (
        cnpj               text PRIMARY KEY CHECK (cnpj ~ '^[0-9]{14}$'),
        name               text NOT NULL,
        municipality_code  text REFERENCES public_data.municipalities (code_ibge),
        source_record_id   uuid REFERENCES public_data.source_records (id),
        first_seen_at      timestamptz NOT NULL DEFAULT now(),
        updated_at         timestamptz NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE public_data.beneficiary_aliases (
        cnpj              text NOT NULL REFERENCES public_data.beneficiaries (cnpj),
        name              text NOT NULL,
        source_record_id  uuid REFERENCES public_data.source_records (id),
        first_seen_at     timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (cnpj, name)
    )
    """,
    # Fila: jobs passam a referenciar a fonte.
    "ALTER TABLE ingestion.jobs ADD CONSTRAINT jobs_source_fk "
    "FOREIGN KEY (source_id) REFERENCES public_data.sources (id)",
    # Organização ↔ município de referência (oficial) e cobertura (vínculo privado).
    "ALTER TABLE core.organizations ADD CONSTRAINT organizations_municipality_fk "
    "FOREIGN KEY (municipality_code_ibge) REFERENCES public_data.municipalities (code_ibge)",
    """
    CREATE TABLE core.organization_municipalities (
        organization_id    uuid NOT NULL REFERENCES core.organizations (id) ON DELETE CASCADE,
        municipality_code  text NOT NULL REFERENCES public_data.municipalities (code_ibge),
        created_at         timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (organization_id, municipality_code)
    )
    """,
    "ALTER TABLE core.organization_municipalities ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE core.organization_municipalities FORCE ROW LEVEL SECURITY",
    "CREATE POLICY owner_all ON core.organization_municipalities TO virtus_owner "
    "USING (true) WITH CHECK (true)",
    f"""CREATE POLICY org_municipalities_select ON core.organization_municipalities
        FOR SELECT TO virtus_runtime
        USING ({ADMIN} OR (organization_id = {ORG} AND {MEMBER_ROLE} IS NOT NULL))""",
    f"""CREATE POLICY org_municipalities_manage ON core.organization_municipalities
        FOR ALL TO virtus_runtime
        USING ({ADMIN} OR (organization_id = {ORG} AND {MEMBER_ROLE} = 'admin_org'))
        WITH CHECK ({ADMIN} OR (organization_id = {ORG} AND {MEMBER_ROLE} = 'admin_org'))""",
    # ---------------------------------------------------------------- catálogo inicial
    # Status reflete a verificação documental real (docs/INTEGRACOES-VALIDADAS.md).
    """
    INSERT INTO public_data.sources
        (id, code, name, publisher, docs_url, base_url, auth, status, contract_doc,
         contract_verified_at, min_interval_ms, notes)
    VALUES
        ('01a20000-0000-7000-8000-000000000001', 'ibge.localidades', 'IBGE — Localidades',
         'Instituto Brasileiro de Geografia e Estatística',
         'https://servicodados.ibge.gov.br/api/docs/localidades',
         'https://servicodados.ibge.gov.br/api/v1/localidades', 'nenhuma', 'ativo',
         'docs/integrations/ibge.md', '2026-11-24T00:00:00Z', 1000,
         'UFs e municípios; contrato validado na documentação e por chamada real'),
        ('01a20000-0000-7000-8000-000000000002', 'cgu.api', 'CGU — API do Portal da Transparência',
         'Controladoria-Geral da União',
         'https://api.portaldatransparencia.gov.br/swagger-ui/index.html',
         'https://api.portaldatransparencia.gov.br/api-de-dados', 'chave_api', 'nao_verificado',
         NULL, NULL, 2000, 'Emendas, documentos, convênios, sanções; exige chave nova (P2)'),
        ('01a20000-0000-7000-8000-000000000003', 'cgu.download', 'CGU — Dados em massa',
         'Controladoria-Geral da União', 'https://portaldatransparencia.gov.br/download-de-dados',
         NULL, 'nenhuma', 'nao_verificado', NULL, NULL, 2000, 'Arquivos históricos (CSV)'),
        ('01a20000-0000-7000-8000-000000000004', 'pncp.consulta', 'PNCP — API de consulta',
         'Portal Nacional de Contratações Públicas',
         'https://pncp.gov.br/api/consulta/swagger-ui/index.html', NULL, 'a_confirmar',
         'nao_verificado', NULL, NULL, 1000, 'Contratações, atas e contratos'),
        ('01a20000-0000-7000-8000-000000000005', 'siconfi', 'SICONFI — API de dados abertos',
         'Secretaria do Tesouro Nacional', 'https://apidatalake.tesouro.gov.br/docs/siconfi/',
         NULL, 'a_confirmar', 'nao_verificado', NULL, NULL, 1000, 'RREO, RGF, DCA'),
        ('01a20000-0000-7000-8000-000000000006', 'transferegov', 'Transferegov',
         'Ministério da Gestão e da Inovação em Serviços Públicos',
         'https://www.gov.br/transferegov/pt-br', NULL, 'a_confirmar', 'nao_verificado',
         NULL, NULL, 1000, 'Instrumentos e transferências por modalidade'),
        ('01a20000-0000-7000-8000-000000000007', 'fns', 'Fundo Nacional de Saúde — consulta',
         'Ministério da Saúde', 'https://consultafns.saude.gov.br/', NULL, 'a_confirmar',
         'nao_verificado', NULL, NULL, 2000, 'Repasses SUS; API não presumida'),
        ('01a20000-0000-7000-8000-000000000008', 'investsus', 'InvestSUS', 'Ministério da Saúde',
         'https://investsus.saude.gov.br/', NULL, 'importacao_manual', 'nao_verificado',
         NULL, NULL, 2000, 'Propostas e planos; importação institucional autorizada'),
        ('01a20000-0000-7000-8000-000000000009', 'goias.dados_abertos',
         'Goiás — Dados Abertos', 'Governo do Estado de Goiás', 'https://dadosabertos.go.gov.br/',
         NULL, 'a_confirmar', 'nao_verificado', NULL, NULL, 2000,
         'Emendas estaduais; API a confirmar'),
        ('01a20000-0000-7000-8000-00000000000a', 'goias.sislog', 'SISLOG — EmendasGO',
         'Governo do Estado de Goiás', 'https://sislog.go.gov.br/', NULL, 'importacao_manual',
         'nao_verificado', NULL, NULL, 2000, 'Exportação oficial quando disponível'),
        ('01a20000-0000-7000-8000-00000000000b', 'dou', 'Diário Oficial da União',
         'Imprensa Nacional', 'https://www.in.gov.br/', NULL, 'a_confirmar', 'nao_verificado',
         NULL, NULL, 2000, 'Portarias'),
        ('01a20000-0000-7000-8000-00000000000c', 'bvs.legislacao_saude',
         'Biblioteca Virtual em Saúde — legislação', 'Ministério da Saúde',
         'https://bvsms.saude.gov.br/', NULL, 'nenhuma', 'nao_verificado', NULL, NULL, 2000,
         'Normas do SUS para o catálogo de evidências')
    """,
    # ---------------------------------------------------------------- privilégios
    "GRANT SELECT ON public_data.sources, public_data.source_records, public_data.states, "
    "public_data.municipalities, public_data.beneficiaries, public_data.beneficiary_aliases "
    "TO virtus_runtime",
    "GRANT SELECT ON ingestion.sync_runs, ingestion.checkpoints TO virtus_runtime",
    "GRANT SELECT, INSERT, DELETE ON core.organization_municipalities TO virtus_runtime",
    "GRANT SELECT ON public_data.sources TO virtus_ingestion",
    "GRANT UPDATE (status, updated_at) ON public_data.sources TO virtus_ingestion",
    "GRANT SELECT, INSERT ON public_data.source_records TO virtus_ingestion",
    "GRANT UPDATE (superseded_at) ON public_data.source_records TO virtus_ingestion",
    "GRANT SELECT, INSERT, UPDATE ON public_data.states, public_data.municipalities, "
    "public_data.beneficiaries TO virtus_ingestion",
    "GRANT SELECT, INSERT ON public_data.beneficiary_aliases TO virtus_ingestion",
    "GRANT SELECT, INSERT, UPDATE ON ingestion.sync_runs, ingestion.checkpoints "
    "TO virtus_ingestion",
]

DOWNGRADE = [
    "DROP TABLE IF EXISTS core.organization_municipalities",
    "ALTER TABLE core.organizations DROP CONSTRAINT IF EXISTS organizations_municipality_fk",
    "ALTER TABLE ingestion.jobs DROP CONSTRAINT IF EXISTS jobs_source_fk",
    "DROP TABLE IF EXISTS public_data.beneficiary_aliases, public_data.beneficiaries, "
    "public_data.municipalities, public_data.states",
    "DROP TABLE IF EXISTS public_data.source_records",
    "DROP TABLE IF EXISTS ingestion.checkpoints, ingestion.sync_runs",
    "DROP TABLE IF EXISTS public_data.sources",
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    for stmt in DOWNGRADE:
        op.execute(stmt)
