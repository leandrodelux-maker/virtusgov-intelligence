"""Fila de e-mail transacional (P13): convites e redefinições de senha.

`enfileirar` grava a mensagem CIFRADA na mesma transação do convite/redefinição. `enviar` reserva
(lease + fencing), decifra, envia e conclui; é chamado pela API logo após responder (só os ids da
requisição) e pelo worker a cada minuto (pendentes). O conteúdo é apagado do banco ao concluir.
"""

import hashlib
import hmac
import json
import uuid
from dataclasses import dataclass

from sqlalchemy import Connection, Engine, text

from virtusgov.config import AppSettings
from virtusgov.ids import new_id
from virtusgov.logging import get_logger
from virtusgov.mail import Mailer, Message
from virtusgov.security import crypto

JOB_TYPE = "email.enviar"
LEASE_S = 120
log = get_logger(__name__)


def _chave(settings: AppSettings) -> bytes:
    return hmac.new(settings.secret_bytes, b"virtusgov:mail-outbox", hashlib.sha256).digest()


def enfileirar(conn: Connection, settings: AppSettings, msg: Message, finalidade: str) -> uuid.UUID:
    mensagem_id = new_id()
    claro = json.dumps(
        {"to": msg.to, "subject": msg.subject, "body": msg.body, "headers": msg.headers},
        ensure_ascii=False,
    ).encode("utf-8")
    conn.execute(
        text("INSERT INTO core.mail_outbox (id, purpose, payload) VALUES (:i, :p, :b)"),
        {
            "i": mensagem_id,
            "p": finalidade,
            "b": crypto.encrypt(_chave(settings), claro, aad=mensagem_id.bytes),
        },
    )
    return mensagem_id


@dataclass
class ResultadoEnvio:
    enviados: int = 0
    falhas: int = 0


def enviar(
    engine: Engine,
    settings: AppSettings,
    mailer: Mailer,
    *,
    ids: list[uuid.UUID] | None = None,
    limite: int = 50,
) -> ResultadoEnvio:
    """Nunca levanta exceção: falha de envio fica registrada para nova tentativa (backoff)."""
    res = ResultadoEnvio()
    dono = new_id()
    try:
        with engine.begin() as conn:
            reservadas = conn.execute(
                text("SELECT * FROM ingestion.email_reservar(:d, :ids, :l, :s)"),
                {"d": dono, "ids": ids, "l": limite, "s": LEASE_S},
            ).all()
    except Exception as exc:  # noqa: BLE001 — banco indisponível: o worker tenta depois
        log.error("email_fila_reserva_falhou", erro=type(exc).__name__)
        return res
    chave = _chave(settings)
    for r in reservadas:
        ok, erro, definitivo = False, None, False
        try:
            dados = json.loads(crypto.decrypt(chave, bytes(r.payload), aad=r.id.bytes))
            mailer.send(
                Message(
                    to=dados["to"],
                    subject=dados["subject"],
                    body=dados["body"],
                    headers=dados.get("headers") or {},
                )
            )
            ok = True
        except crypto.DecryptionError:
            # SESSION_SECRET trocado: o conteúdo não pode mais ser lido; não insistir.
            erro, definitivo = "conteúdo ilegível (segredo trocado)", True
        except Exception as exc:  # noqa: BLE001 — SMTP fora do ar, recusa etc.
            erro = type(exc).__name__
        with engine.begin() as conn:
            conn.execute(
                text("SELECT ingestion.email_concluir(:i, :d, :ok, :e, :def)"),
                {"i": r.id, "d": dono, "ok": ok, "e": erro, "def": definitivo},
            )
        if ok:
            res.enviados += 1
        else:
            res.falhas += 1
            log.warning("email_fila_falha", tentativa=r.attempts, erro=erro)
    return res
