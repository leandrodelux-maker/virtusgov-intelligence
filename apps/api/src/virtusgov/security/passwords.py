"""Senhas com Argon2id (parâmetros mínimos OWASP: m=19 MiB, t=2, p=1) e política NIST 800-63B."""

from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

MIN_LENGTH = 12
MAX_LENGTH = 128

_HASHER = PasswordHasher(
    time_cost=2, memory_cost=19_456, parallelism=1, hash_len=32, salt_len=16, type=Type.ID
)
# Verificação contra hash fictício quando o usuário não existe: tempo de resposta equivalente.
_DUMMY_HASH = _HASHER.hash("virtusgov-senha-ficticia-para-tempo-constante")


class PasswordPolicyError(ValueError):
    """Senha não atende à política; a mensagem é exibível ao usuário (PT-BR)."""


def validate_policy(password: str, *, email: str | None = None) -> None:
    if len(password) < MIN_LENGTH:
        raise PasswordPolicyError(f"A senha deve ter ao menos {MIN_LENGTH} caracteres.")
    if len(password) > MAX_LENGTH:
        raise PasswordPolicyError(f"A senha deve ter no máximo {MAX_LENGTH} caracteres.")
    if len(set(password)) < 4:
        raise PasswordPolicyError("A senha não pode ser formada por caracteres repetidos.")
    if email:
        local = email.split("@", 1)[0].lower()
        if len(local) >= 4 and local in password.lower():
            raise PasswordPolicyError("A senha não pode conter o seu e-mail.")


def hash_password(password: str) -> str:
    return _HASHER.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    try:
        return _HASHER.verify(password_hash or _DUMMY_HASH, password) and password_hash is not None
    except VerifyMismatchError, VerificationError, InvalidHashError:
        return False


def needs_rehash(password_hash: str) -> bool:
    return _HASHER.check_needs_rehash(password_hash)
