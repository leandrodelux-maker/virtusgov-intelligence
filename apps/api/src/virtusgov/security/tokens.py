"""Tokens opacos (256 bits), hashes para armazenamento, CSRF vinculado à sessão e chaves HMAC."""

import hashlib
import hmac
import secrets
import uuid


def new_token() -> str:
    """Token aleatório de 256 bits, URL-safe. Só o hash vai para o banco."""
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> bytes:
    return hashlib.sha256(token.encode("utf-8")).digest()


def csrf_token(secret: bytes, session_id: uuid.UUID) -> str:
    """CSRF sincronizado e sem estado: HMAC do id da sessão (muda a cada sessão)."""
    return hmac.new(secret, b"csrf:" + session_id.bytes, hashlib.sha256).hexdigest()


def verify_csrf(secret: bytes, session_id: uuid.UUID, candidate: str | None) -> bool:
    if not candidate:
        return False
    return hmac.compare_digest(csrf_token(secret, session_id), candidate)


def keyed_hash(secret: bytes, domain: str, value: str) -> bytes:
    """HMAC-SHA256 com separação de domínio (ex.: chaves de rate limit por IP/e-mail).

    Evita guardar IP/e-mail em claro e impede reversão por força bruta sem o segredo.
    """
    return hmac.new(secret, f"{domain}:{value}".encode(), hashlib.sha256).digest()
