"""Canais de entrega: e-mail (Mailer existente) e WhatsApp via WAHA (opcional, desligado).

WAHA — contrato verificado em 24/11/2026 na documentação oficial
(https://waha.devlike.pro/docs/how-to/send-messages/): `POST /api/sendText` com corpo
`{"session", "chatId", "text"}`, `chatId` no formato `<número>@c.us` e autenticação pelo
cabeçalho `X-Api-Key`. Instância própria, NÃO validada com servidor real (sem instância nem
autorização institucional) — ver docs/integrations/waha.md. Só é usado com WAHA_ENABLED=true.
"""

from dataclasses import dataclass
from typing import Protocol
from urllib.parse import urlsplit

import httpx2

from virtusgov.mail import Mailer, Message


@dataclass(frozen=True, slots=True)
class Envio:
    """Conteúdo já montado. `destino` é e-mail (canal email) ou telefone E.164 sem '+'."""

    destino: str
    assunto: str
    corpo: str
    cabecalhos: dict[str, str]


class FalhaDeEntrega(RuntimeError):
    """Falha do canal. A mensagem é curta e nunca contém o conteúdo enviado."""


class Canal(Protocol):
    def enviar(self, envio: Envio) -> None: ...


@dataclass
class CanalEmail:
    mailer: Mailer

    def enviar(self, envio: Envio) -> None:
        try:
            self.mailer.send(
                Message(
                    to=envio.destino,
                    subject=envio.assunto,
                    body=envio.corpo,
                    headers=envio.cabecalhos,
                )
            )
        except OSError as exc:  # smtplib.SMTPException herda de OSError
            raise FalhaDeEntrega(f"e-mail: {type(exc).__name__}") from exc


@dataclass
class CanalWaha:
    base_url: str
    api_key: str
    session: str
    transport: httpx2.BaseTransport | None = None

    def __post_init__(self) -> None:
        partes = urlsplit(self.base_url)
        if partes.scheme not in {"https", "http"} or not partes.netloc:
            raise ValueError("WAHA_BASE_URL inválida")

    def enviar(self, envio: Envio) -> None:
        corpo = {
            "session": self.session,
            "chatId": f"{envio.destino}@c.us",
            "text": f"{envio.assunto}\n\n{envio.corpo}"[:4000],
        }
        try:
            with httpx2.Client(
                base_url=self.base_url.rstrip("/"),
                timeout=15,
                transport=self.transport,
                follow_redirects=False,
            ) as client:
                r = client.post(
                    "/api/sendText",
                    json=corpo,
                    headers={"X-Api-Key": self.api_key, "Accept": "application/json"},
                )
        except httpx2.HTTPError as exc:
            raise FalhaDeEntrega(f"waha: {type(exc).__name__}") from exc
        if r.status_code >= 300:
            raise FalhaDeEntrega(f"waha: HTTP {r.status_code}")
