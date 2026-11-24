import base64
import os
import uuid

import pytest
from cryptography.hazmat.primitives.hashes import SHA1
from cryptography.hazmat.primitives.twofactor.totp import TOTP

from virtusgov.security import crypto, passwords, tokens, totp

# ------------------------------------------------------------------ senhas


def test_hash_argon2id_com_parametros_owasp() -> None:
    h = passwords.hash_password("uma senha bem longa 2026")
    assert h.startswith("$argon2id$v=19$m=19456,t=2,p=1$")
    assert passwords.verify_password(h, "uma senha bem longa 2026")
    assert not passwords.verify_password(h, "outra senha bem longa")


def test_verify_sem_hash_retorna_falso_sem_excecao() -> None:
    assert passwords.verify_password(None, "qualquer senha longa") is False


def test_verify_hash_corrompido_retorna_falso() -> None:
    assert passwords.verify_password("$argon2id$lixo", "qualquer senha longa") is False


def test_needs_rehash_detecta_parametros_antigos() -> None:
    from argon2 import PasswordHasher

    antigo = PasswordHasher(time_cost=1, memory_cost=8192, parallelism=1).hash("senha antiga longa")
    assert passwords.needs_rehash(antigo)
    assert not passwords.needs_rehash(passwords.hash_password("senha nova bem longa"))


@pytest.mark.parametrize(
    ("senha", "trecho"),
    [
        ("curta", "12"),
        ("x" * 129, "128"),
        ("aaaaaaaaaaaaaa", "repet"),
        ("maria.silva2026", "e-mail"),
    ],
)
def test_politica_de_senha(senha: str, trecho: str) -> None:
    with pytest.raises(passwords.PasswordPolicyError, match=trecho):
        passwords.validate_policy(senha, email="maria.silva@prefeitura.go.gov.br")


def test_politica_aceita_frase_longa() -> None:
    passwords.validate_policy("cerrado goiano ao amanhecer", email="maria@x.gov.br")


# ------------------------------------------------------------------ tokens


def test_token_tem_256_bits_e_hash_sha256() -> None:
    token = tokens.new_token()
    assert len(base64.urlsafe_b64decode(token + "=" * (-len(token) % 4))) == 32
    assert len(tokens.hash_token(token)) == 32
    assert tokens.hash_token(token) == tokens.hash_token(token)
    assert tokens.new_token() != token


def test_csrf_vinculado_a_sessao_e_segredo() -> None:
    secret = b"s" * 32
    sid = uuid.uuid4()
    tok = tokens.csrf_token(secret, sid)
    assert tokens.verify_csrf(secret, sid, tok)
    assert not tokens.verify_csrf(secret, uuid.uuid4(), tok)
    assert not tokens.verify_csrf(b"t" * 32, sid, tok)
    assert not tokens.verify_csrf(secret, sid, "")
    assert not tokens.verify_csrf(secret, sid, None)


def test_chave_de_rate_limit_e_hmac_nao_reversivel() -> None:
    a = tokens.keyed_hash(b"k" * 32, "ip", "200.1.2.3")
    assert len(a) == 32
    assert a != tokens.keyed_hash(b"k" * 32, "email", "200.1.2.3"), "separação de domínio"
    assert a != tokens.keyed_hash(b"j" * 32, "ip", "200.1.2.3")


# ------------------------------------------------------------------ cifra


def test_aes_gcm_ida_e_volta_com_aad() -> None:
    key = crypto.load_key(base64.urlsafe_b64encode(os.urandom(32)).decode())
    blob = crypto.encrypt(key, b"segredo", aad=b"user-1")
    assert crypto.decrypt(key, blob, aad=b"user-1") == b"segredo"
    with pytest.raises(crypto.DecryptionError):
        crypto.decrypt(key, blob, aad=b"user-2")


def test_chave_invalida_e_rejeitada() -> None:
    with pytest.raises(ValueError):
        crypto.load_key("curta")


# ------------------------------------------------------------------ TOTP (RFC 6238)


def test_totp_aceita_codigo_atual_e_janela_de_um_passo() -> None:
    secret = totp.generate_secret()
    ref = TOTP(secret, 6, SHA1(), 30)  # noqa: S303 — SHA-1 é o padrão RFC 6238
    agora = 1_790_000_000
    assert totp.verify(secret, ref.generate(agora).decode(), now=agora) == agora // 30
    anterior = ref.generate(agora - 30).decode()
    assert totp.verify(secret, anterior, now=agora) == agora // 30 - 1
    muito_antigo = ref.generate(agora - 120).decode()
    assert totp.verify(secret, muito_antigo, now=agora) is None


@pytest.mark.parametrize("codigo", ["", "12345", "1234567", "abcdef", " 123456"])
def test_totp_rejeita_formato_invalido(codigo: str) -> None:
    assert totp.verify(totp.generate_secret(), codigo, now=1_790_000_000) is None


def test_uri_de_provisionamento() -> None:
    uri = totp.provisioning_uri(totp.generate_secret(), "ana@prefeitura.gov.br")
    assert uri.startswith("otpauth://totp/VirtusGov")
    assert "issuer=VirtusGov" in uri
