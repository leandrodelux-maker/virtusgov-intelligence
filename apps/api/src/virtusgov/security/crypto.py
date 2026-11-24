"""Cifra simétrica AES-256-GCM para segredos em repouso (ex.: segredo TOTP)."""

import base64
import binascii
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

NONCE_LEN = 12


class DecryptionError(Exception):
    """Dado adulterado, chave errada ou AAD divergente."""


def load_key(encoded: str) -> bytes:
    """Chave em base64 URL-safe com exatamente 32 bytes (gere com `secrets.token_urlsafe(32)`)."""
    try:
        key = base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4))
    except (binascii.Error, ValueError) as exc:
        raise ValueError("chave de cifra inválida (base64)") from exc
    if len(key) != 32:
        raise ValueError("chave de cifra deve ter 32 bytes")
    return key


def encrypt(key: bytes, plaintext: bytes, *, aad: bytes) -> bytes:
    nonce = os.urandom(NONCE_LEN)
    return nonce + AESGCM(key).encrypt(nonce, plaintext, aad)


def decrypt(key: bytes, blob: bytes, *, aad: bytes) -> bytes:
    try:
        return AESGCM(key).decrypt(blob[:NONCE_LEN], blob[NONCE_LEN:], aad)
    except (InvalidTag, ValueError) as exc:
        raise DecryptionError("não foi possível decifrar o segredo") from exc
