"""Fila de e-mail transacional (P13) no PostgreSQL 17 real, com dados SINTÉTICOS de teste."""

import uuid

from sqlalchemy import Engine, text

from tests.db.cenarios import Cenario, entrar
from virtusgov import email_fila
from virtusgov.config import AppSettings
from virtusgov.ids import new_id
from virtusgov.mail import MemoryMailer, Message

SEGREDO = "s" * 40  # o mesmo SESSION_SECRET do cenário de testes da API


class SmtpForaDoAr:
    def send(self, message: Message) -> None:
        raise ConnectionRefusedError("smtp indisponível")


def _settings(segredo: str = SEGREDO) -> AppSettings:
    return AppSettings(session_secret=segredo)  # type: ignore[arg-type]


def _linha(admin_engine: Engine, email_id: uuid.UUID | None = None) -> object:
    with admin_engine.connect() as c:
        if email_id is None:
            return c.execute(
                text("SELECT * FROM core.mail_outbox ORDER BY created_at DESC LIMIT 1")
            ).one()
        return c.execute(
            text("SELECT * FROM core.mail_outbox WHERE id = :i"), {"i": email_id}
        ).one()


def test_convite_nao_depende_do_smtp_e_worker_reenvia(
    cenario: Cenario, ingestion_engine: Engine
) -> None:
    client = cenario.client()
    client.app.state.mailer = SmtpForaDoAr()  # type: ignore[attr-defined]
    entrar(client, cenario.admin_a.email)
    convidado = f"fila.{new_id().hex[:8]}@teste.gov.br"
    r = client.post("/api/v1/organizacao/convites", json={"email": convidado, "papel": "leitor"})
    assert r.status_code == 201, "SMTP fora do ar não derruba a criação do convite"
    linha = _linha(cenario.admin_engine)
    assert linha.status == "pendente" and linha.attempts == 1 and linha.last_error  # type: ignore[attr-defined]
    payload = bytes(linha.payload)  # type: ignore[attr-defined]
    assert convidado.encode() not in payload and b"#token=" not in payload, "conteúdo cifrado"
    # O runtime não lê a fila.
    leitura = client.get("/api/v1/organizacao/convites")
    assert convidado in leitura.text
    with cenario.admin_engine.begin() as c:
        c.execute(
            text("UPDATE core.mail_outbox SET next_attempt_at = now() WHERE id = :i"),
            {"i": linha.id},  # type: ignore[attr-defined]
        )
    caixa = MemoryMailer()
    res = email_fila.enviar(ingestion_engine, _settings(), caixa)
    assert res.enviados == 1 and caixa.sent[0].to == convidado
    assert "#token=" in caixa.sent[0].body
    depois = _linha(cenario.admin_engine, linha.id)  # type: ignore[attr-defined]
    assert depois.status == "enviado" and depois.payload is None, "conteúdo apagado ao enviar"  # type: ignore[attr-defined]
    assert email_fila.enviar(ingestion_engine, _settings(), caixa).enviados == 0, "sem duplicar"


def test_fencing_tentativas_e_segredo_trocado(cenario: Cenario, ingestion_engine: Engine) -> None:
    msg = Message(to="fila.fencing@teste.gov.br", subject="Teste", body="corpo sintético")
    with cenario.admin_engine.begin() as c:
        ids = [email_fila.enfileirar(c, _settings(), msg, "convite") for _ in range(2)]
    dono, intruso = new_id(), new_id()
    with ingestion_engine.begin() as c:
        reservadas = c.execute(
            text("SELECT * FROM ingestion.email_reservar(:d, :ids, 10, 60)"),
            {"d": dono, "ids": [ids[0]]},
        ).all()
        assert [r.id for r in reservadas] == [ids[0]]
        outra = c.execute(
            text("SELECT * FROM ingestion.email_reservar(:d, :ids, 10, 60)"),
            {"d": intruso, "ids": [ids[0]]},
        ).all()
        assert outra == [], "reservada não é reservada de novo durante o lease"
        assert (
            c.execute(
                text("SELECT ingestion.email_concluir(:i, :d, true, NULL, false)"),
                {"i": ids[0], "d": intruso},
            ).scalar()
            is None
        ), "quem não detém a reserva não conclui (fencing)"
    # Esgotar tentativas: falha definitiva e conteúdo apagado.
    with cenario.admin_engine.begin() as c:
        c.execute(
            text("UPDATE core.mail_outbox SET attempts = 7, lease_until = NULL WHERE id = :i"),
            {"i": ids[0]},
        )
    email_fila.enviar(ingestion_engine, _settings(), SmtpForaDoAr(), ids=[ids[0]])
    falha = _linha(cenario.admin_engine, ids[0])
    assert falha.status == "falha" and falha.payload is None and falha.attempts == 8  # type: ignore[attr-defined]
    # SESSION_SECRET trocado: conteúdo ilegível vira falha definitiva, sem tentar de novo.
    res = email_fila.enviar(ingestion_engine, _settings("x" * 40), MemoryMailer(), ids=[ids[1]])
    assert res.falhas == 1
    ilegivel = _linha(cenario.admin_engine, ids[1])
    assert ilegivel.status == "falha" and "segredo" in ilegivel.last_error  # type: ignore[attr-defined]
