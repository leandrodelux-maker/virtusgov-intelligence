"""Isolamento multi-tenant no banco (RLS FORCE) com o papel runtime REAL.

Qualquer falha aqui é crítica: significa vazamento entre organizações.
"""

import secrets
import uuid
from collections.abc import Iterator
from dataclasses import dataclass

import psycopg
import pytest
from sqlalchemy import Connection, Engine, text
from sqlalchemy.exc import DBAPIError, ProgrammingError

from virtusgov.ids import new_id

FAKE_HASH = "$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHQ$aGFzaGhhc2hoYXNoaGFzaA"


@dataclass(frozen=True)
class Mundo:
    org_a: uuid.UUID
    org_b: uuid.UUID
    admin_a: uuid.UUID
    admin_b: uuid.UUID
    leitor_a: uuid.UUID
    plataforma: uuid.UUID
    busca_a: uuid.UUID
    busca_b: uuid.UUID


def ctx(
    conn: Connection,
    user: uuid.UUID | None,
    org: uuid.UUID | None = None,
    *,
    platform_admin: bool = False,
) -> None:
    conn.execute(
        text(
            "SELECT set_config('app.user_id', :u, true),"
            " set_config('app.organization_id', :o, true),"
            " set_config('app.platform_admin', :a, true)"
        ),
        {"u": str(user or ""), "o": str(org or ""), "a": "on" if platform_admin else ""},
    )


@pytest.fixture
def mundo(admin_engine: Engine) -> Iterator[Mundo]:
    m = Mundo(*(new_id() for _ in range(8)))
    suffix = secrets.token_hex(6)
    with admin_engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO core.organizations (id, name, type, slug) VALUES "
                "(:a, 'Prefeitura A', 'prefeitura', :sa), (:b, 'Prefeitura B', 'prefeitura', :sb)"
            ),
            {"a": m.org_a, "b": m.org_b, "sa": f"a-{suffix}", "sb": f"b-{suffix}"},
        )
        for uid, nome, admin in [
            (m.admin_a, "Admin A", False),
            (m.admin_b, "Admin B", False),
            (m.leitor_a, "Leitor A", False),
            (m.plataforma, "Admin Plataforma", True),
        ]:
            c.execute(
                text(
                    "INSERT INTO core.users (id, email_normalized, display_name, password_hash,"
                    " is_platform_admin) VALUES (:id, :email, :nome, :h, :adm)"
                ),
                {
                    "id": uid,
                    "email": f"{uid.hex}@teste.gov.br",
                    "nome": nome,
                    "h": FAKE_HASH,
                    "adm": admin,
                },
            )
        c.execute(
            text(
                "INSERT INTO core.memberships (organization_id, user_id, role) VALUES "
                "(:a, :aa, 'admin_org'), (:b, :ab, 'admin_org'), (:a, :la, 'leitor')"
            ),
            {"a": m.org_a, "b": m.org_b, "aa": m.admin_a, "ab": m.admin_b, "la": m.leitor_a},
        )
        c.execute(
            text(
                "INSERT INTO workspace.saved_searches"
                " (id, organization_id, created_by, name, module)"
                " VALUES (:sa, :a, :aa, 'Busca A', 'emendas'), (:sb, :b, :ab, 'Busca B', 'emendas')"
            ),
            {
                "sa": m.busca_a,
                "sb": m.busca_b,
                "a": m.org_a,
                "b": m.org_b,
                "aa": m.admin_a,
                "ab": m.admin_b,
            },
        )
        c.execute(
            text(
                "INSERT INTO audit.events (id, organization_id, action) VALUES "
                "(:e1, :a, 'teste.evento_a'), (:e2, :b, 'teste.evento_b')"
            ),
            {"e1": new_id(), "e2": new_id(), "a": m.org_a, "b": m.org_b},
        )
    yield m


def _ids(conn: Connection, sql: str) -> set[uuid.UUID]:
    return set(conn.execute(text(sql)).scalars())


def test_sem_contexto_nada_e_visivel(runtime_engine: Engine, mundo: Mundo) -> None:
    with runtime_engine.begin() as c:
        assert _ids(c, "SELECT id FROM workspace.saved_searches") == set()
        assert _ids(c, "SELECT id FROM core.organizations") == set()
        assert _ids(c, "SELECT id FROM core.users") == set()
        assert c.execute(text("SELECT count(*) FROM audit.events")).scalar() == 0


def test_tenant_a_nao_ve_dados_de_b(runtime_engine: Engine, mundo: Mundo) -> None:
    with runtime_engine.begin() as c:
        ctx(c, mundo.admin_a, mundo.org_a)
        assert _ids(c, "SELECT id FROM workspace.saved_searches") == {mundo.busca_a}
        assert _ids(c, "SELECT id FROM core.organizations") == {mundo.org_a}
        assert mundo.admin_b not in _ids(c, "SELECT id FROM core.users")
        orgs = set(c.execute(text("SELECT DISTINCT organization_id FROM audit.events")).scalars())
        assert orgs == {mundo.org_a}
        # Acesso direto por ID ao recurso de B: nenhuma linha.
        row = c.execute(
            text("SELECT id FROM workspace.saved_searches WHERE id = :id"), {"id": mundo.busca_b}
        ).first()
        assert row is None


def test_contexto_forjado_com_org_alheia_nao_abre_dados(
    runtime_engine: Engine, mundo: Mundo
) -> None:
    """Mesmo se a aplicação errar e definir a org B para um membro de A, o banco recusa."""
    with runtime_engine.begin() as c:
        ctx(c, mundo.admin_a, mundo.org_b)
        assert _ids(c, "SELECT id FROM workspace.saved_searches") == set()
        assert c.execute(text("SELECT count(*) FROM audit.events")).scalar() == 0
        assert (
            _ids(
                c,
                "SELECT user_id FROM core.memberships WHERE organization_id = :b".replace(
                    ":b", f"'{mundo.org_b}'"
                ),
            )
            == set()
        )


def test_escrita_em_outro_tenant_e_bloqueada(runtime_engine: Engine, mundo: Mundo) -> None:
    with runtime_engine.begin() as c:
        ctx(c, mundo.admin_a, mundo.org_a)
        upd = c.execute(
            text("UPDATE workspace.saved_searches SET name = 'invadido' WHERE id = :id"),
            {"id": mundo.busca_b},
        )
        assert upd.rowcount == 0
        dele = c.execute(
            text("DELETE FROM workspace.saved_searches WHERE id = :id"), {"id": mundo.busca_b}
        )
        assert dele.rowcount == 0
    with runtime_engine.connect() as c, pytest.raises(ProgrammingError):
        ctx(c, mundo.admin_a, mundo.org_a)
        c.execute(
            text(
                "INSERT INTO workspace.saved_searches (id, organization_id, created_by, name,"
                " module) VALUES (:id, :b, :u, 'x', 'emendas')"
            ),
            {"id": new_id(), "b": mundo.org_b, "u": mundo.admin_a},
        )


def test_fk_composta_impede_autor_de_outra_org(admin_engine: Engine, mundo: Mundo) -> None:
    with admin_engine.connect() as c, pytest.raises(DBAPIError) as err:
        c.execute(
            text(
                "INSERT INTO workspace.saved_searches (id, organization_id, created_by, name,"
                " module) VALUES (:id, :a, :ub, 'x', 'emendas')"
            ),
            {"id": new_id(), "a": mundo.org_a, "ub": mundo.admin_b},
        )
    assert isinstance(err.value.orig, psycopg.errors.ForeignKeyViolation)


def test_contexto_nao_vaza_entre_transacoes_do_pool(migrated: dict, mundo: Mundo) -> None:
    from tests.db.conftest import _engine

    engine = _engine(migrated["runtime"])
    engine.pool.dispose()
    try:
        with engine.begin() as c:
            ctx(c, mundo.admin_a, mundo.org_a)
            pid_1 = c.execute(text("SELECT pg_backend_pid()")).scalar()
            assert _ids(c, "SELECT id FROM workspace.saved_searches") == {mundo.busca_a}
        with engine.begin() as c:
            pid_2 = c.execute(text("SELECT pg_backend_pid()")).scalar()
            assert pid_1 == pid_2, "o teste precisa reutilizar a mesma conexão do pool"
            assert _ids(c, "SELECT id FROM workspace.saved_searches") == set()
            assert c.execute(text("SELECT core.current_org_id()")).scalar() is None
    finally:
        engine.dispose()


def test_guc_de_admin_sem_usuario_admin_nao_tem_efeito(
    runtime_engine: Engine, mundo: Mundo
) -> None:
    with runtime_engine.begin() as c:
        ctx(c, mundo.admin_a, None, platform_admin=True)
        assert c.execute(text("SELECT core.is_platform_admin()")).scalar() is False
        assert _ids(c, "SELECT id FROM core.organizations") == {mundo.org_a}
    with runtime_engine.begin() as c:
        ctx(c, mundo.plataforma, None, platform_admin=True)
        assert {mundo.org_a, mundo.org_b} <= _ids(c, "SELECT id FROM core.organizations")


def test_runtime_nao_le_colunas_secretas(runtime_engine: Engine, mundo: Mundo) -> None:
    for col in ("password_hash", "mfa_secret_encrypted", "failed_logins"):
        with runtime_engine.connect() as c, pytest.raises(ProgrammingError) as err:
            ctx(c, mundo.admin_a, mundo.org_a)
            c.execute(text(f"SELECT {col} FROM core.users"))
        assert isinstance(err.value.orig, psycopg.errors.InsufficientPrivilege)
    with runtime_engine.connect() as c, pytest.raises(ProgrammingError):
        c.execute(text("SELECT token_hash FROM core.sessions"))
    with runtime_engine.connect() as c, pytest.raises(ProgrammingError):
        c.execute(text("SELECT token_hash FROM core.invitations"))


def test_leitor_nao_gerencia_membros_nem_le_auditoria(runtime_engine: Engine, mundo: Mundo) -> None:
    with runtime_engine.begin() as c:
        ctx(c, mundo.leitor_a, mundo.org_a)
        assert c.execute(text("SELECT count(*) FROM audit.events")).scalar() == 0
        upd = c.execute(
            text("UPDATE core.memberships SET role = 'admin_org' WHERE user_id = :u"),
            {"u": mundo.leitor_a},
        )
        assert upd.rowcount == 0, "leitor não pode se promover"


def test_ultimo_admin_nao_pode_ser_rebaixado(runtime_engine: Engine, mundo: Mundo) -> None:
    with runtime_engine.connect() as c, pytest.raises(DBAPIError) as err:
        ctx(c, mundo.admin_a, mundo.org_a)
        c.execute(
            text("UPDATE core.memberships SET role = 'leitor' WHERE user_id = :u"),
            {"u": mundo.admin_a},
        )
    assert "administrador" in str(err.value.orig)


def test_funcoes_definer_tem_search_path_fixo_e_sem_execute_publico(
    admin_engine: Engine,
) -> None:
    with admin_engine.connect() as c:
        rows = c.execute(
            text(
                "SELECT p.oid::regprocedure::text AS sig, p.proconfig,"
                " has_function_privilege('public', p.oid, 'EXECUTE') AS publico"
                " FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace"
                " WHERE n.nspname = 'core' AND p.prosecdef"
            )
        ).all()
    assert len(rows) >= 15
    for row in rows:
        assert row.proconfig and any(cfg.startswith("search_path=") for cfg in row.proconfig), row
        assert row.publico is False, row.sig


def test_toda_tabela_privada_tem_rls_forcado(admin_engine: Engine) -> None:
    with admin_engine.connect() as c:
        rows = c.execute(
            text(
                "SELECT n.nspname || '.' || c.relname AS tabela,"
                " c.relrowsecurity, c.relforcerowsecurity"
                " FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace"
                " WHERE c.relkind = 'r' AND n.nspname IN ('core', 'workspace', 'audit')"
            )
        ).all()
    publicas = {"core.permissions", "core.role_permissions"}
    for row in rows:
        if row.tabela in publicas:
            continue
        assert row.relrowsecurity and row.relforcerowsecurity, f"{row.tabela} sem RLS FORCE"
