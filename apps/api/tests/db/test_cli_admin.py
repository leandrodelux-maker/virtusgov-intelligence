import secrets

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.engine import URL

from virtusgov.scripts.criar_admin import criar_admin, main
from virtusgov.security import passwords

SENHA = "chapada dos veadeiros 2026"


def test_cria_admin_da_plataforma_com_auditoria(
    migrated: dict[str, URL], admin_engine: Engine
) -> None:
    email = f"admin.{secrets.token_hex(3)}@teste.gov.br"
    url = migrated["migrator"].render_as_string(hide_password=False)
    user_id, created = criar_admin(url, email, "Admin Teste", SENHA)
    assert created is True
    with admin_engine.connect() as c:
        row = c.execute(
            text("SELECT is_platform_admin, password_hash FROM core.users WHERE id = :u"),
            {"u": user_id},
        ).one()
        evento = c.execute(
            text(
                "SELECT count(*) FROM audit.events WHERE object_id = :u "
                "AND action = 'admin.plataforma_concedido'"
            ),
            {"u": str(user_id)},
        ).scalar()
    assert row.is_platform_admin is True
    assert passwords.verify_password(row.password_hash, SENHA)
    assert evento == 1


def test_promove_existente_sem_trocar_senha(migrated: dict[str, URL], admin_engine: Engine) -> None:
    email = f"promo.{secrets.token_hex(3)}@teste.gov.br"
    url = migrated["migrator"].render_as_string(hide_password=False)
    user_id, _ = criar_admin(url, email, "Primeiro", SENHA)
    with admin_engine.begin() as c:
        c.execute(
            text("UPDATE core.users SET is_platform_admin = false WHERE id = :u"), {"u": user_id}
        )
    again, created = criar_admin(url, email, "Outro Nome", "outra senha longa demais")
    assert again == user_id and created is False
    with admin_engine.connect() as c:
        h = c.execute(
            text("SELECT password_hash FROM core.users WHERE id = :u"), {"u": user_id}
        ).scalar()
    assert passwords.verify_password(h, SENHA), "senha original preservada"


def test_cli_recusa_senha_fraca(migrated: dict[str, URL], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(
        "MIGRATION_DATABASE_URL", migrated["migrator"].render_as_string(hide_password=False)
    )
    monkeypatch.setenv("VIRTUS_ADMIN_SENHA", "curta")
    assert main(["--email", "fraca@teste.gov.br", "--nome", "Fraca"]) == 1


def test_runtime_nao_consegue_se_promover(runtime_engine: Engine) -> None:
    from sqlalchemy.exc import ProgrammingError

    with runtime_engine.connect() as c, pytest.raises(ProgrammingError):
        c.execute(text("UPDATE core.users SET is_platform_admin = true"))
