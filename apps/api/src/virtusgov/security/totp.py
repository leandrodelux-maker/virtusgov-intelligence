"""TOTP (RFC 6238) via `cryptography`: 6 dígitos, SHA-1, passo de 30 s, janela de ±1 passo.

`verify` devolve o passo aceito para que o chamador aplique anti-replay no banco
(core.use_own_mfa_step: cada passo só vale uma vez e deve ser crescente).
"""

import os
import re
import time

from cryptography.hazmat.primitives.hashes import SHA1
from cryptography.hazmat.primitives.twofactor import InvalidToken
from cryptography.hazmat.primitives.twofactor.totp import TOTP

DIGITS = 6
STEP_SECONDS = 30
ISSUER = "VirtusGov"
_CODE_RE = re.compile(r"^[0-9]{6}$")


def generate_secret() -> bytes:
    return os.urandom(20)  # 160 bits, recomendado pela RFC 4226


def _totp(secret: bytes) -> TOTP:
    return TOTP(secret, DIGITS, SHA1(), STEP_SECONDS, enforce_key_length=True)  # noqa: S303 — SHA-1 é o padrão RFC 6238 aceito por apps autenticadores


def provisioning_uri(secret: bytes, account_name: str) -> str:
    return _totp(secret).get_provisioning_uri(account_name, ISSUER)


def verify(secret: bytes, code: str, *, now: float | None = None, window: int = 1) -> int | None:
    if not _CODE_RE.match(code):
        return None
    current = int((time.time() if now is None else now) // STEP_SECONDS)
    otp = _totp(secret)
    for step in range(current - window, current + window + 1):
        try:
            otp.verify(code.encode(), step * STEP_SECONDS)
        except InvalidToken:
            continue
        return step
    return None
