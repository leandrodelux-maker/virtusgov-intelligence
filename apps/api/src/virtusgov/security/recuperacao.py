"""Códigos de recuperação do MFA (P11): uso único, 50 bits cada, guardados só como HMAC.

Formato exibido: `XXXXX-XXXXX` no alfabeto Crockford base32 (sem I, L, O, U). Na entrada, hífens,
espaços e minúsculas são aceitos, e O/I/L são lidos como 0/1/1 (erros comuns de digitação).
O HMAC usa uma subchave derivada da MFA_ENCRYPTION_KEY e inclui o id do usuário: o mesmo código
não vale para outra pessoa, e um vazamento só do banco não permite testar códigos.
"""

import hashlib
import hmac
import re
import secrets
import uuid

ALFABETO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
QUANTIDADE = 10
_TAMANHO = 10
_TROCAS = str.maketrans({"O": "0", "I": "1", "L": "1"})
_VALIDO = re.compile(rf"[{ALFABETO}]{{{_TAMANHO}}}")


def gerar() -> list[str]:
    codigos: set[str] = set()
    while len(codigos) < QUANTIDADE:
        bruto = "".join(secrets.choice(ALFABETO) for _ in range(_TAMANHO))
        codigos.add(f"{bruto[:5]}-{bruto[5:]}")
    return sorted(codigos)


def normalizar(codigo: str) -> str | None:
    limpo = re.sub(r"[\s-]", "", codigo or "").upper().translate(_TROCAS)
    return limpo if _VALIDO.fullmatch(limpo) else None


def hash_codigo(chave_mfa: bytes, usuario: uuid.UUID, codigo: str) -> bytes:
    """`codigo` já normalizado (sem hífen)."""
    subchave = hmac.new(chave_mfa, b"virtusgov:mfa-recovery-codes", hashlib.sha256).digest()
    return hmac.new(subchave, usuario.bytes + codigo.encode("ascii"), hashlib.sha256).digest()
