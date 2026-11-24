"""Envio de e-mail transacional com backends intercambiáveis.

- smtp: produção/staging (STARTTLS por padrão).
- arquivo: desenvolvimento — grava .eml em MAIL_FILE_DIR (fora do repositório); tokens
  nunca vão para logs nem para respostas da API.
- memoria: testes automatizados.
- desativado: não envia; registra apenas que um envio foi suprimido (sem conteúdo).
"""

import smtplib
import ssl
from dataclasses import dataclass, field
from datetime import UTC, datetime
from email.message import EmailMessage
from pathlib import Path
from typing import Protocol

from virtusgov.config import AppSettings
from virtusgov.ids import new_id
from virtusgov.logging import get_logger

log = get_logger(__name__)


@dataclass(frozen=True, slots=True)
class Message:
    to: str
    subject: str
    body: str
    # Cabeçalhos extras (ex.: Message-ID determinístico, List-Unsubscribe). Sem dados pessoais.
    headers: dict[str, str] = field(default_factory=dict)


class Mailer(Protocol):
    def send(self, message: Message) -> None: ...


def _build(settings_from: str, message: Message) -> EmailMessage:
    email = EmailMessage()
    email["From"] = settings_from
    email["To"] = message.to
    email["Subject"] = message.subject
    email["Date"] = datetime.now(UTC).strftime("%a, %d %b %Y %H:%M:%S +0000")
    for nome, valor in message.headers.items():
        email[nome] = valor
    email.set_content(message.body)
    return email


@dataclass
class MemoryMailer:
    sent: list[Message] = field(default_factory=list)

    def send(self, message: Message) -> None:
        self.sent.append(message)


@dataclass
class FileMailer:
    directory: Path
    sender: str

    def send(self, message: Message) -> None:
        self.directory.mkdir(parents=True, exist_ok=True)
        path = self.directory / f"{datetime.now(UTC):%Y%m%dT%H%M%S}-{new_id().hex[:8]}.eml"
        path.write_bytes(bytes(_build(self.sender, message)))
        log.info("email_gravado_em_arquivo", arquivo=path.name)


@dataclass
class SmtpMailer:
    host: str
    port: int
    sender: str
    user: str | None
    password: str | None
    starttls: bool

    def send(self, message: Message) -> None:
        with smtplib.SMTP(self.host, self.port, timeout=15) as smtp:
            if self.starttls:
                smtp.starttls(context=ssl.create_default_context())
            if self.user and self.password:
                smtp.login(self.user, self.password)
            smtp.send_message(_build(self.sender, message))


class DisabledMailer:
    def send(self, message: Message) -> None:
        log.warning("email_suprimido_backend_desativado", assunto=message.subject)


def build_mailer(settings: AppSettings) -> Mailer:
    match settings.mail_backend:
        case "smtp":
            if not settings.smtp_host:
                raise ValueError("SMTP_HOST é obrigatório com MAIL_BACKEND=smtp")
            return SmtpMailer(
                host=settings.smtp_host,
                port=settings.smtp_port,
                sender=settings.mail_from,
                user=settings.smtp_user,
                password=settings.smtp_password.get_secret_value()
                if settings.smtp_password
                else None,
                starttls=settings.smtp_starttls,
            )
        case "arquivo":
            if not settings.mail_file_dir:
                raise ValueError("MAIL_FILE_DIR é obrigatório com MAIL_BACKEND=arquivo")
            return FileMailer(Path(settings.mail_file_dir), settings.mail_from)
        case "memoria":
            return MemoryMailer()
        case _:
            return DisabledMailer()
