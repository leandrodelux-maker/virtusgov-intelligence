"""Cria (ou promove) um administrador da plataforma. Não existe cadastro público de admin.

Uso (a partir de apps/api, com MIGRATION_DATABASE_URL do papel virtus_migrator):
    uv run python -m virtusgov.scripts.criar_admin --email ana@orgao.gov.br --nome "Ana Souza"
A senha é lida de VIRTUS_ADMIN_SENHA ou solicitada no terminal (sem eco). Nunca passe a
senha como argumento de linha de comando (fica no histórico do shell e na lista de processos).
"""

import argparse
import getpass
import os
import sys
import uuid

from sqlalchemy import create_engine, pool, text

from virtusgov import audit
from virtusgov.api.schemas import normalize_email
from virtusgov.ids import new_id
from virtusgov.security import passwords


def criar_admin(migration_url: str, email: str, nome: str, senha: str) -> tuple[uuid.UUID, bool]:
    """Retorna (id do usuário, criado_agora). Usuário existente é promovido sem trocar a senha."""
    email = normalize_email(email)
    nome = nome.strip()
    if not 2 <= len(nome) <= 120:
        raise ValueError("Informe um nome entre 2 e 120 caracteres.")
    passwords.validate_policy(senha, email=email)
    engine = create_engine(migration_url, poolclass=pool.NullPool)
    try:
        with engine.begin() as conn:
            conn.execute(text('SET LOCAL ROLE "virtus_owner"'))
            existing = conn.execute(
                text("SELECT id FROM core.users WHERE email_normalized = :e FOR UPDATE"),
                {"e": email},
            ).scalar()
            if existing is not None:
                conn.execute(
                    text(
                        "UPDATE core.users SET is_platform_admin = true, updated_at = now() "
                        "WHERE id = :u"
                    ),
                    {"u": existing},
                )
                user_id, created = existing, False
            else:
                user_id, created = new_id(), True
                conn.execute(
                    text(
                        "INSERT INTO core.users (id, email_normalized, display_name, "
                        "password_hash, is_platform_admin) VALUES (:i, :e, :n, :h, true)"
                    ),
                    {"i": user_id, "e": email, "n": nome, "h": passwords.hash_password(senha)},
                )
            audit.record(
                conn,
                "admin.plataforma_concedido",
                object_type="usuario",
                object_id=user_id,
                metadata={"origem": "cli", "conta_criada": created},
            )
    finally:
        engine.dispose()
    return user_id, created


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Cria ou promove administrador da plataforma.")
    parser.add_argument("--email", required=True)
    parser.add_argument("--nome", required=True)
    args = parser.parse_args(argv)

    url = os.environ.get("MIGRATION_DATABASE_URL")
    if not url:
        print("Defina MIGRATION_DATABASE_URL (papel virtus_migrator).", file=sys.stderr)
        return 2
    senha = os.environ.get("VIRTUS_ADMIN_SENHA") or getpass.getpass("Senha do administrador: ")
    try:
        user_id, created = criar_admin(url, args.email, args.nome, senha)
    except (ValueError, passwords.PasswordPolicyError) as exc:
        print(f"Erro: {exc}", file=sys.stderr)
        return 1
    acao = "criado" if created else "promovido (senha mantida)"
    print(f"Administrador da plataforma {acao}: {user_id}")
    print("Ative a verificação em duas etapas no primeiro acesso (obrigatória em produção).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
