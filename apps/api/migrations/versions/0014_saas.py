"""administração SaaS: planos e limites (aplicados no banco), cobrança manual, marca,
onboarding, portal público com projeção explícita e aprovação, encerramento com retenção

Revision ID: 0014
Revises: 0013
Create Date: 2026-11-24

- Limites do plano aplicados por TRIGGERS (membros, convites, dossiês, armazenamento,
  assinaturas de alerta, orçamento de IA): valem para todos os caminhos (API, funções
  SECURITY DEFINER, admin). Violação → SQLSTATE `VG001` (API responde 409 `limite_do_plano`).
  A linha do plano da organização é bloqueada (FOR UPDATE) para serializar verificações.
- Mudança de plano registrada em `core.plan_changes` (inclui uso acima do novo limite).
- Portal público: rascunho → em revisão → publicado/rejeitado → retirado; quem aprova não pode
  ser quem criou. A projeção (lista branca de campos) é congelada no rascunho e copiada para
  `public_data.portal_publications` só na publicação. Documentos privados nunca entram.
- Encerramento: o admin da organização solicita; o admin da plataforma executa. Nada é apagado
  aqui: `purge_after` respeita a maior `retention_until` dos documentos (expurgo: P16).
- Plano "piloto" semeado com limites INICIAIS de configuração (editáveis pelo admin da
  plataforma); preço nulo = definido em contrato (cobrança manual).
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEFINER = "SECURITY DEFINER SET search_path = pg_catalog, pg_temp"
ME = "(SELECT core.current_user_id())"
ORG = "(SELECT core.current_org_id())"
ROLE = "(SELECT core.current_member_role())"
ADMIN = "(SELECT core.is_platform_admin())"
WRITE = f"({ROLE} IN ('admin_org', 'gestor', 'analista', 'controle_interno'))"

UPGRADE = [
    """
    CREATE TABLE core.plans (
        code                     text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]{2,30}$'),
        name                     text NOT NULL CHECK (length(btrim(name)) BETWEEN 3 AND 80),
        description              text CHECK (length(description) <= 500),
        max_members              integer NOT NULL CHECK (max_members >= 1),
        max_dossiers             integer NOT NULL CHECK (max_dossiers >= 0),
        max_storage_mb           integer NOT NULL CHECK (max_storage_mb >= 0),
        max_alert_subscriptions  integer NOT NULL CHECK (max_alert_subscriptions >= 0),
        max_ai_budget_usd        numeric(12,2) NOT NULL CHECK (max_ai_budget_usd >= 0),
        monthly_price_brl        numeric(12,2) CHECK (monthly_price_brl >= 0),
        active                   boolean NOT NULL DEFAULT true,
        created_at               timestamptz NOT NULL DEFAULT now(),
        updated_at               timestamptz NOT NULL DEFAULT now()
    )
    """,
    """
    INSERT INTO core.plans (code, name, description, max_members, max_dossiers, max_storage_mb,
        max_alert_subscriptions, max_ai_budget_usd, monthly_price_brl)
    VALUES ('piloto', 'Piloto', 'Plano inicial do piloto (limites de configuração editáveis; '
            'preço definido em contrato).', 15, 100, 2048, 50, 50.00, NULL)
    """,
    """
    CREATE TABLE core.organization_plans (
        organization_id  uuid PRIMARY KEY REFERENCES core.organizations (id) ON DELETE CASCADE,
        plan_code        text NOT NULL REFERENCES core.plans (code),
        billing_status   text NOT NULL DEFAULT 'teste'
                         CHECK (billing_status IN ('teste', 'em_dia', 'pendente',
                                                   'inadimplente', 'isento')),
        started_at       timestamptz NOT NULL DEFAULT now(),
        updated_at       timestamptz NOT NULL DEFAULT now()
    )
    """,
    "INSERT INTO core.organization_plans (organization_id, plan_code) "
    "SELECT id, 'piloto' FROM core.organizations",
    """
    CREATE TABLE core.plan_changes (
        id               uuid PRIMARY KEY,
        organization_id  uuid NOT NULL REFERENCES core.organizations (id) ON DELETE CASCADE,
        from_plan        text REFERENCES core.plans (code),
        to_plan          text NOT NULL REFERENCES core.plans (code),
        changed_by       uuid NOT NULL REFERENCES core.users (id),
        reason           text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
        over_limit       jsonb NOT NULL DEFAULT '{}'::jsonb,
        changed_at       timestamptz NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE TABLE core.invoices (
        id                 uuid PRIMARY KEY,
        organization_id    uuid NOT NULL REFERENCES core.organizations (id) ON DELETE CASCADE,
        reference_month    date NOT NULL CHECK (extract(day FROM reference_month) = 1),
        amount_brl         numeric(12,2) NOT NULL CHECK (amount_brl > 0),
        due_date           date NOT NULL,
        status             text NOT NULL DEFAULT 'aberta'
                           CHECK (status IN ('aberta', 'paga', 'cancelada')),
        paid_at            timestamptz,
        payment_reference  text CHECK (length(payment_reference) <= 200),
        note               text CHECK (length(note) <= 1000),
        created_by         uuid NOT NULL REFERENCES core.users (id),
        created_at         timestamptz NOT NULL DEFAULT now(),
        updated_at         timestamptz NOT NULL DEFAULT now(),
        CHECK (status <> 'paga' OR paid_at IS NOT NULL)
    )
    """,
    "CREATE UNIQUE INDEX invoices_month_uq ON core.invoices (organization_id, reference_month) "
    "WHERE status <> 'cancelada'",
    """
    CREATE TABLE core.organization_branding (
        organization_id  uuid PRIMARY KEY REFERENCES core.organizations (id) ON DELETE CASCADE,
        display_name     text CHECK (length(btrim(display_name)) BETWEEN 3 AND 120),
        primary_color    text CHECK (primary_color ~ '^#[0-9a-fA-F]{6}$'),
        logo_storage_key text CHECK (logo_storage_key ~ '^[0-9a-f]{64}$'),
        logo_mime        text CHECK (logo_mime IN ('image/png', 'image/jpeg')),
        logo_sha256      bytea CHECK (length(logo_sha256) = 32),
        updated_by       uuid REFERENCES core.users (id),
        updated_at       timestamptz NOT NULL DEFAULT now(),
        CHECK ((logo_storage_key IS NULL) = (logo_mime IS NULL))
    )
    """,
    """
    CREATE TABLE core.onboarding_requests (
        id                uuid PRIMARY KEY,
        institution_name  text NOT NULL CHECK (length(btrim(institution_name)) BETWEEN 3 AND 200),
        institution_type  text NOT NULL CHECK (institution_type IN ('prefeitura', 'fundo',
                              'secretaria', 'camara', 'consorcio', 'outro')),
        cnpj              text NOT NULL CHECK (cnpj ~ '^[0-9]{14}$'),
        municipality_code text REFERENCES public_data.municipalities (code_ibge),
        contact_name      text NOT NULL CHECK (length(btrim(contact_name)) BETWEEN 3 AND 120),
        contact_email     text NOT NULL CHECK (length(contact_email) <= 254),
        message           text CHECK (length(message) <= 2000),
        consent_at        timestamptz NOT NULL,
        status            text NOT NULL DEFAULT 'pendente'
                          CHECK (status IN ('pendente', 'aprovada', 'rejeitada')),
        decided_by        uuid REFERENCES core.users (id),
        decided_at        timestamptz,
        decision_note     text CHECK (length(decision_note) <= 1000),
        organization_id   uuid REFERENCES core.organizations (id) ON DELETE SET NULL,
        created_at        timestamptz NOT NULL DEFAULT now()
    )
    """,
    "ALTER TABLE core.organizations ADD COLUMN closure_requested_at timestamptz, "
    "ADD COLUMN closure_requested_by uuid REFERENCES core.users (id), "
    "ADD COLUMN closed_at timestamptz, ADD COLUMN purge_after date",
    """
    CREATE TABLE workspace.publications (
        id                uuid PRIMARY KEY,
        organization_id   uuid NOT NULL,
        dossier_id        uuid,
        kind              text NOT NULL CHECK (kind IN ('dossie_resumo')),
        title             text NOT NULL CHECK (length(btrim(title)) BETWEEN 3 AND 200),
        projection        jsonb NOT NULL CHECK (jsonb_typeof(projection) = 'object'),
        content_sha256    bytea NOT NULL CHECK (length(content_sha256) = 32),
        status            text NOT NULL DEFAULT 'rascunho'
                          CHECK (status IN ('rascunho', 'em_revisao', 'publicada', 'rejeitada',
                                            'retirada')),
        created_by        uuid NOT NULL REFERENCES core.users (id),
        created_at        timestamptz NOT NULL DEFAULT now(),
        submitted_at      timestamptz,
        reviewed_by       uuid REFERENCES core.users (id),
        reviewed_at       timestamptz,
        review_note       text CHECK (length(review_note) <= 1000),
        published_at      timestamptz,
        withdrawn_at      timestamptz,
        UNIQUE (organization_id, id),
        FOREIGN KEY (organization_id, dossier_id)
            REFERENCES workspace.dossiers (organization_id, id) ON DELETE SET NULL (dossier_id),
        CHECK (reviewed_by IS NULL OR reviewed_by <> created_by),
        CHECK (status <> 'publicada' OR (published_at IS NOT NULL AND reviewed_by IS NOT NULL))
    )
    """,
    """
    CREATE TABLE public_data.portal_publications (
        id                 uuid PRIMARY KEY,
        organization_id    uuid NOT NULL REFERENCES core.organizations (id) ON DELETE CASCADE,
        organization_slug  text NOT NULL,
        kind               text NOT NULL,
        title              text NOT NULL,
        projection         jsonb NOT NULL,
        content_sha256     bytea NOT NULL,
        published_at       timestamptz NOT NULL
    )
    """,
    "CREATE INDEX portal_publications_slug_idx ON public_data.portal_publications "
    "(organization_slug, published_at DESC)",
    # ------------------------------------------------------------------ RLS
    *[
        stmt
        for t in (
            "core.plans",
            "core.organization_plans",
            "core.plan_changes",
            "core.invoices",
            "core.organization_branding",
            "core.onboarding_requests",
            "workspace.publications",
        )
        for stmt in (
            f"ALTER TABLE {t} ENABLE ROW LEVEL SECURITY",
            f"ALTER TABLE {t} FORCE ROW LEVEL SECURITY",
            f"CREATE POLICY owner_all ON {t} TO virtus_owner USING (true) WITH CHECK (true)",
        )
    ],
    # Planos: catálogo legível por usuários autenticados; gestão só pelo admin da plataforma.
    "CREATE POLICY plans_select ON core.plans FOR SELECT TO virtus_runtime USING (true)",
    f"CREATE POLICY plans_admin ON core.plans FOR ALL TO virtus_runtime USING ({ADMIN}) "
    f"WITH CHECK ({ADMIN})",
    f"""CREATE POLICY org_plans_select ON core.organization_plans FOR SELECT TO virtus_runtime
        USING ({ADMIN} OR (organization_id = {ORG} AND {ROLE} IS NOT NULL))""",
    f"CREATE POLICY org_plans_admin ON core.organization_plans FOR ALL TO virtus_runtime "
    f"USING ({ADMIN}) WITH CHECK ({ADMIN})",
    f"""CREATE POLICY plan_changes_select ON core.plan_changes FOR SELECT TO virtus_runtime
        USING ({ADMIN} OR (organization_id = {ORG} AND {ROLE} = 'admin_org'))""",
    f"CREATE POLICY plan_changes_insert ON core.plan_changes FOR INSERT TO virtus_runtime "
    f"WITH CHECK ({ADMIN})",
    f"""CREATE POLICY invoices_select ON core.invoices FOR SELECT TO virtus_runtime
        USING ({ADMIN} OR (organization_id = {ORG} AND {ROLE} = 'admin_org'))""",
    f"CREATE POLICY invoices_admin ON core.invoices FOR ALL TO virtus_runtime "
    f"USING ({ADMIN}) WITH CHECK ({ADMIN})",
    f"""CREATE POLICY branding_select ON core.organization_branding FOR SELECT TO virtus_runtime
        USING ({ADMIN} OR (organization_id = {ORG} AND {ROLE} IS NOT NULL))""",
    f"""CREATE POLICY branding_write ON core.organization_branding FOR ALL TO virtus_runtime
        USING (organization_id = {ORG} AND {ROLE} = 'admin_org')
        WITH CHECK (organization_id = {ORG} AND {ROLE} = 'admin_org')""",
    f"CREATE POLICY onboarding_admin ON core.onboarding_requests FOR ALL TO virtus_runtime "
    f"USING ({ADMIN}) WITH CHECK ({ADMIN})",
    f"""CREATE POLICY publications_select ON workspace.publications FOR SELECT TO virtus_runtime
        USING (organization_id = {ORG} AND {ROLE} IS NOT NULL)""",
    f"""CREATE POLICY publications_insert ON workspace.publications FOR INSERT TO virtus_runtime
        WITH CHECK (organization_id = {ORG} AND created_by = {ME} AND {WRITE})""",
    f"""CREATE POLICY publications_update ON workspace.publications FOR UPDATE TO virtus_runtime
        USING (organization_id = {ORG} AND {WRITE}
               AND status IN ('rascunho', 'em_revisao', 'rejeitada'))
        WITH CHECK (organization_id = {ORG} AND {WRITE}
                    AND status IN ('rascunho', 'em_revisao'))""",
    "GRANT SELECT, INSERT, UPDATE ON core.plans TO virtus_runtime",
    "GRANT SELECT, INSERT, UPDATE ON core.organization_plans TO virtus_runtime",
    "GRANT SELECT, INSERT ON core.plan_changes TO virtus_runtime",
    "GRANT SELECT, INSERT, UPDATE ON core.invoices TO virtus_runtime",
    "GRANT SELECT, INSERT, UPDATE ON core.organization_branding TO virtus_runtime",
    "GRANT SELECT, UPDATE ON core.onboarding_requests TO virtus_runtime",
    "GRANT SELECT, INSERT ON workspace.publications TO virtus_runtime",
    # UPDATE direto só para rascunho ↔ envio à revisão; publicar/rejeitar/retirar só pelas
    # funções abaixo (que exigem portal.aprovar e revisor diferente do autor).
    "GRANT UPDATE (status, submitted_at) ON workspace.publications TO virtus_runtime",
    "GRANT SELECT ON public_data.portal_publications TO virtus_runtime",
    # Auditoria: ações do admin da plataforma SOBRE uma organização (plano, fatura, suspensão,
    # encerramento) entram na trilha dessa organização, visível ao auditor dela.
    "DROP POLICY events_insert ON audit.events",
    f"""CREATE POLICY events_insert ON audit.events FOR INSERT TO virtus_runtime
        WITH CHECK ((organization_id IS NULL OR organization_id = {ORG} OR {ADMIN})
                    AND (actor_user_id IS NULL OR actor_user_id = {ME}))""",
    # ------------------------------------------------------------------ permissões
    """
    INSERT INTO core.permissions (code, description) VALUES
        ('portal.publicar', 'Preparar e enviar publicações do portal público para revisão'),
        ('portal.aprovar', 'Aprovar, rejeitar e retirar publicações do portal público'),
        ('organizacao.administrar', 'Marca, plano, faturas, exportação e encerramento')
    """,
    """
    INSERT INTO core.role_permissions (role, permission_code)
    SELECT r.role, r.code FROM (VALUES
        ('admin_org', 'portal.publicar'), ('admin_org', 'portal.aprovar'),
        ('admin_org', 'organizacao.administrar'),
        ('gestor', 'portal.publicar'), ('analista', 'portal.publicar'),
        ('controle_interno', 'portal.publicar'), ('controle_interno', 'portal.aprovar')
    ) AS r(role, code)
    """,
    # ------------------------------------------------------------------ limites
    f"""
    CREATE FUNCTION core.verificar_limite_plano() RETURNS trigger
    LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE
        v_org  uuid := NEW.organization_id;
        v_p    core.plans;
        v_uso  numeric;
    BEGIN
        -- Serializa verificações concorrentes da mesma organização.
        PERFORM 1 FROM core.organization_plans WHERE organization_id = v_org FOR UPDATE;
        SELECT p.* INTO v_p FROM core.organization_plans op
          JOIN core.plans p ON p.code = op.plan_code WHERE op.organization_id = v_org;
        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = 'VG001',
                MESSAGE = 'Organização sem plano definido.';
        END IF;
        IF TG_TABLE_NAME = 'memberships' THEN
            IF NEW.status <> 'ativo'
               OR (TG_OP = 'UPDATE' AND OLD.status = 'ativo') THEN
                RETURN NEW;
            END IF;
            SELECT count(*) INTO v_uso FROM core.memberships
             WHERE organization_id = v_org AND status = 'ativo';
            IF v_uso >= v_p.max_members THEN
                RAISE EXCEPTION USING ERRCODE = 'VG001', MESSAGE = format(
                    'Limite do plano %s atingido: %s membros ativos.', v_p.name, v_p.max_members);
            END IF;
        ELSIF TG_TABLE_NAME = 'invitations' THEN
            SELECT (SELECT count(*) FROM core.memberships
                     WHERE organization_id = v_org AND status = 'ativo')
                 + (SELECT count(*) FROM core.invitations
                     WHERE organization_id = v_org AND accepted_at IS NULL
                       AND revoked_at IS NULL AND expires_at > now())
              INTO v_uso;
            IF v_uso >= v_p.max_members THEN
                RAISE EXCEPTION USING ERRCODE = 'VG001', MESSAGE = format(
                    'Limite do plano %s atingido: %s membros (ativos + convites pendentes).',
                    v_p.name, v_p.max_members);
            END IF;
        ELSIF TG_TABLE_NAME = 'dossiers' THEN
            SELECT count(*) INTO v_uso FROM workspace.dossiers WHERE organization_id = v_org;
            IF v_uso >= v_p.max_dossiers THEN
                RAISE EXCEPTION USING ERRCODE = 'VG001', MESSAGE = format(
                    'Limite do plano %s atingido: %s dossiês.', v_p.name, v_p.max_dossiers);
            END IF;
        ELSIF TG_TABLE_NAME = 'document_versions' THEN
            SELECT coalesce(sum(size_bytes), 0) INTO v_uso FROM workspace.document_versions
             WHERE organization_id = v_org;
            IF v_uso + NEW.size_bytes > v_p.max_storage_mb::numeric * 1048576 THEN
                RAISE EXCEPTION USING ERRCODE = 'VG001', MESSAGE = format(
                    'Limite do plano %s atingido: %s MB de armazenamento.', v_p.name,
                    v_p.max_storage_mb);
            END IF;
        ELSIF TG_TABLE_NAME = 'alert_subscriptions' THEN
            SELECT count(*) INTO v_uso FROM workspace.alert_subscriptions
             WHERE organization_id = v_org;
            IF v_uso >= v_p.max_alert_subscriptions THEN
                RAISE EXCEPTION USING ERRCODE = 'VG001', MESSAGE = format(
                    'Limite do plano %s atingido: %s assinaturas de alerta.', v_p.name,
                    v_p.max_alert_subscriptions);
            END IF;
        ELSIF TG_TABLE_NAME = 'ai_settings' THEN
            IF NEW.monthly_budget_usd > v_p.max_ai_budget_usd THEN
                RAISE EXCEPTION USING ERRCODE = 'VG001', MESSAGE = format(
                    'O plano %s permite orçamento de IA de até USD %s por mês.', v_p.name,
                    v_p.max_ai_budget_usd);
            END IF;
        END IF;
        RETURN NEW;
    END
    $$
    """,
    "REVOKE ALL ON FUNCTION core.verificar_limite_plano() FROM PUBLIC",
    "CREATE TRIGGER limite_plano BEFORE INSERT OR UPDATE OF status ON core.memberships "
    "FOR EACH ROW EXECUTE FUNCTION core.verificar_limite_plano()",
    "CREATE TRIGGER limite_plano BEFORE INSERT ON core.invitations "
    "FOR EACH ROW EXECUTE FUNCTION core.verificar_limite_plano()",
    "CREATE TRIGGER limite_plano BEFORE INSERT ON workspace.dossiers "
    "FOR EACH ROW EXECUTE FUNCTION core.verificar_limite_plano()",
    "CREATE TRIGGER limite_plano BEFORE INSERT ON workspace.document_versions "
    "FOR EACH ROW EXECUTE FUNCTION core.verificar_limite_plano()",
    "CREATE TRIGGER limite_plano BEFORE INSERT ON workspace.alert_subscriptions "
    "FOR EACH ROW EXECUTE FUNCTION core.verificar_limite_plano()",
    "CREATE TRIGGER limite_plano BEFORE INSERT OR UPDATE OF monthly_budget_usd "
    "ON workspace.ai_settings FOR EACH ROW EXECUTE FUNCTION core.verificar_limite_plano()",
    # Toda organização nova nasce no plano piloto (em teste); o admin da plataforma muda depois.
    f"""
    CREATE FUNCTION core.plano_inicial() RETURNS trigger LANGUAGE plpgsql {DEFINER} AS $$
    BEGIN
        INSERT INTO core.organization_plans (organization_id, plan_code)
        VALUES (NEW.id, 'piloto') ON CONFLICT DO NOTHING;
        RETURN NEW;
    END
    $$
    """,
    "REVOKE ALL ON FUNCTION core.plano_inicial() FROM PUBLIC",
    "CREATE TRIGGER plano_inicial AFTER INSERT ON core.organizations "
    "FOR EACH ROW EXECUTE FUNCTION core.plano_inicial()",
    # Uso atual (organização do contexto, se membro; qualquer uma, se admin da plataforma).
    f"""
    CREATE FUNCTION core.uso_organizacao(p_org uuid)
    RETURNS TABLE (membros bigint, convites_pendentes bigint, dossies bigint,
                   armazenamento_bytes numeric, assinaturas_alerta bigint,
                   orcamento_ia_usd numeric)
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT (SELECT count(*) FROM core.memberships
                 WHERE organization_id = p_org AND status = 'ativo'),
               (SELECT count(*) FROM core.invitations WHERE organization_id = p_org
                   AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()),
               (SELECT count(*) FROM workspace.dossiers WHERE organization_id = p_org),
               (SELECT coalesce(sum(size_bytes), 0) FROM workspace.document_versions
                 WHERE organization_id = p_org),
               (SELECT count(*) FROM workspace.alert_subscriptions
                 WHERE organization_id = p_org),
               (SELECT coalesce(max(monthly_budget_usd), 0) FROM workspace.ai_settings
                 WHERE organization_id = p_org)
         WHERE core.is_platform_admin()
            OR (p_org = core.current_org_id() AND core.current_member_role() IS NOT NULL)
    $$
    """,
    # ------------------------------------------------------------------ portal público
    f"""
    CREATE FUNCTION workspace.portal_publicar(p_id uuid, p_nota text) RETURNS boolean
    LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE v record;
    BEGIN
        IF NOT core.current_has_permission('portal.aprovar') THEN
            RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'sem permissão para aprovar';
        END IF;
        SELECT p.*, o.slug, o.status AS org_status INTO v FROM workspace.publications p
          JOIN core.organizations o ON o.id = p.organization_id
         WHERE p.id = p_id AND p.organization_id = core.current_org_id() FOR UPDATE OF p;
        IF NOT FOUND OR v.status <> 'em_revisao' THEN
            RETURN false;
        END IF;
        IF v.created_by = core.current_user_id() THEN
            RAISE EXCEPTION USING ERRCODE = 'VG002',
                MESSAGE = 'Quem preparou a publicação não pode aprová-la.';
        END IF;
        UPDATE workspace.publications SET status = 'publicada',
               reviewed_by = core.current_user_id(), reviewed_at = now(), review_note = p_nota,
               published_at = now()
         WHERE id = p_id;
        INSERT INTO public_data.portal_publications (id, organization_id, organization_slug,
            kind, title, projection, content_sha256, published_at)
        VALUES (v.id, v.organization_id, v.slug, v.kind, v.title, v.projection,
                v.content_sha256, now());
        RETURN true;
    END
    $$
    """,
    f"""
    CREATE FUNCTION workspace.portal_rejeitar(p_id uuid, p_nota text) RETURNS boolean
    LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE v_n integer;
    BEGIN
        IF NOT core.current_has_permission('portal.aprovar') THEN
            RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'sem permissão para rejeitar';
        END IF;
        UPDATE workspace.publications SET status = 'rejeitada',
               reviewed_by = core.current_user_id(), reviewed_at = now(), review_note = p_nota
         WHERE id = p_id AND organization_id = core.current_org_id() AND status = 'em_revisao'
           AND created_by <> core.current_user_id();
        GET DIAGNOSTICS v_n = ROW_COUNT;
        RETURN v_n = 1;
    END
    $$
    """,
    f"""
    CREATE FUNCTION workspace.portal_retirar(p_id uuid) RETURNS boolean
    LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE v_n integer;
    BEGIN
        IF NOT core.current_has_permission('portal.aprovar') THEN
            RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'sem permissão para retirar';
        END IF;
        UPDATE workspace.publications SET status = 'retirada', withdrawn_at = now()
         WHERE id = p_id AND organization_id = core.current_org_id() AND status = 'publicada';
        GET DIAGNOSTICS v_n = ROW_COUNT;
        DELETE FROM public_data.portal_publications
         WHERE id = p_id AND organization_id = core.current_org_id();
        RETURN v_n = 1;
    END
    $$
    """,
    # ------------------------------------------------------------------ encerramento
    f"""
    CREATE FUNCTION core.solicitar_encerramento() RETURNS boolean
    LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE v_n integer;
    BEGIN
        IF core.current_member_role() IS DISTINCT FROM 'admin_org' THEN
            RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'somente admin da organização';
        END IF;
        UPDATE core.organizations SET closure_requested_at = coalesce(closure_requested_at,
               now()), closure_requested_by = coalesce(closure_requested_by,
               core.current_user_id()), updated_at = now()
         WHERE id = core.current_org_id() AND status = 'ativa';
        GET DIAGNOSTICS v_n = ROW_COUNT;
        RETURN v_n = 1;
    END
    $$
    """,
    # Encerra (bloqueia acesso) sem apagar nada; expurgo só após a maior retenção dos documentos
    # e o prazo mínimo informado (P16 executa o expurgo).
    f"""
    CREATE FUNCTION core.admin_encerrar_organizacao(p_org uuid, p_dias_minimos integer)
    RETURNS date LANGUAGE plpgsql {DEFINER} AS $$
    DECLARE v_data date;
    BEGIN
        IF NOT core.is_platform_admin() THEN
            RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'somente admin da plataforma';
        END IF;
        SELECT greatest(current_date + p_dias_minimos,
                        coalesce(max(d.retention_until), current_date))
          INTO v_data FROM workspace.documents d WHERE d.organization_id = p_org;
        UPDATE core.organizations SET status = 'encerrada', closed_at = now(),
               purge_after = v_data, updated_at = now()
         WHERE id = p_org AND closure_requested_at IS NOT NULL AND status <> 'encerrada';
        IF NOT FOUND THEN
            RETURN NULL;
        END IF;
        RETURN v_data;
    END
    $$
    """,
    # Perfil público (sem login) de organização ativa: só campos de vitrine.
    f"""
    CREATE FUNCTION core.portal_organizacao(p_slug text)
    RETURNS TABLE (id uuid, nome text, tipo text, municipio_ibge text, cor_primaria text,
                   tem_logo boolean, logo_storage_key text, logo_mime text, logo_sha256 bytea)
    LANGUAGE sql STABLE {DEFINER} AS $$
        SELECT o.id, coalesce(b.display_name, o.name), o.type, o.municipality_code_ibge,
               b.primary_color, b.logo_storage_key IS NOT NULL, b.logo_storage_key,
               b.logo_mime, b.logo_sha256
          FROM core.organizations o
          LEFT JOIN core.organization_branding b ON b.organization_id = o.id
         WHERE o.slug = p_slug AND o.status = 'ativa'
    $$
    """,
    # Solicitação pública de acesso (sem login): só insere; leitura só pelo admin da plataforma.
    f"""
    CREATE FUNCTION core.registrar_solicitacao(p_nome text, p_tipo text, p_cnpj text,
        p_mun text, p_contato text, p_email text, p_msg text) RETURNS uuid
    LANGUAGE plpgsql VOLATILE {DEFINER} AS $$
    DECLARE v_id uuid := gen_random_uuid();
    BEGIN
        INSERT INTO core.onboarding_requests (id, institution_name, institution_type, cnpj,
            municipality_code, contact_name, contact_email, message, consent_at)
        VALUES (v_id, p_nome, p_tipo, p_cnpj, p_mun, p_contato, lower(p_email), p_msg, now());
        RETURN v_id;
    END
    $$
    """,
    "REVOKE ALL ON FUNCTION core.portal_organizacao(text), "
    "core.registrar_solicitacao(text, text, text, text, text, text, text) FROM PUBLIC",
    "GRANT EXECUTE ON FUNCTION core.portal_organizacao(text), "
    "core.registrar_solicitacao(text, text, text, text, text, text, text) TO virtus_runtime",
    "REVOKE ALL ON FUNCTION core.uso_organizacao(uuid), workspace.portal_publicar(uuid, text), "
    "workspace.portal_rejeitar(uuid, text), workspace.portal_retirar(uuid), "
    "core.solicitar_encerramento(), core.admin_encerrar_organizacao(uuid, integer) FROM PUBLIC",
    "GRANT EXECUTE ON FUNCTION core.uso_organizacao(uuid), workspace.portal_publicar(uuid, text), "
    "workspace.portal_rejeitar(uuid, text), workspace.portal_retirar(uuid), "
    "core.solicitar_encerramento(), core.admin_encerrar_organizacao(uuid, integer) "
    "TO virtus_runtime",
]


def upgrade() -> None:
    for stmt in UPGRADE:
        op.execute(stmt)


def downgrade() -> None:
    for stmt in (
        "DROP POLICY IF EXISTS events_insert ON audit.events",
        "CREATE POLICY events_insert ON audit.events FOR INSERT TO virtus_runtime "
        f"WITH CHECK ((organization_id IS NULL OR organization_id = {ORG}) "
        f"AND (actor_user_id IS NULL OR actor_user_id = {ME}))",
        "DROP TRIGGER IF EXISTS plano_inicial ON core.organizations",
        "DROP TRIGGER IF EXISTS limite_plano ON core.memberships",
        "DROP TRIGGER IF EXISTS limite_plano ON core.invitations",
        "DROP TRIGGER IF EXISTS limite_plano ON workspace.dossiers",
        "DROP TRIGGER IF EXISTS limite_plano ON workspace.document_versions",
        "DROP TRIGGER IF EXISTS limite_plano ON workspace.alert_subscriptions",
        "DROP TRIGGER IF EXISTS limite_plano ON workspace.ai_settings",
        "DROP FUNCTION IF EXISTS core.portal_organizacao(text), "
        "core.registrar_solicitacao(text, text, text, text, text, text, text), "
        "core.admin_encerrar_organizacao(uuid, integer), "
        "core.solicitar_encerramento(), workspace.portal_retirar(uuid), "
        "workspace.portal_rejeitar(uuid, text), workspace.portal_publicar(uuid, text), "
        "core.uso_organizacao(uuid), core.plano_inicial(), core.verificar_limite_plano()",
        "DROP TABLE IF EXISTS public_data.portal_publications, workspace.publications, "
        "core.onboarding_requests, core.organization_branding, core.invoices, "
        "core.plan_changes, core.organization_plans, core.plans",
        "ALTER TABLE core.organizations DROP COLUMN IF EXISTS closure_requested_at, "
        "DROP COLUMN IF EXISTS closure_requested_by, DROP COLUMN IF EXISTS closed_at, "
        "DROP COLUMN IF EXISTS purge_after",
        "DELETE FROM core.role_permissions WHERE permission_code IN "
        "('portal.publicar', 'portal.aprovar', 'organizacao.administrar')",
        "DELETE FROM core.permissions WHERE code IN "
        "('portal.publicar', 'portal.aprovar', 'organizacao.administrar')",
    ):
        op.execute(stmt)
