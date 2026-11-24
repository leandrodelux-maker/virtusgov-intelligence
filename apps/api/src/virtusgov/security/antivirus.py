"""Varredura antivírus de uploads (P17) com o clamd do ClamAV pelo protocolo INSTREAM (TCP).

Protocolo (documentação oficial do clamd, comando INSTREAM): envia `zINSTREAM\\0`, depois blocos
`<tamanho de 4 bytes big-endian><dados>` e um bloco de tamanho zero; a resposta termina em `\\0`:
`stream: OK`, `stream: <assinatura> FOUND` ou `... ERROR`.

Política: com CLAMAV_HOST configurado a varredura é OBRIGATÓRIA (antivírus indisponível → upload
recusado com 503, nunca aceito sem verificação). Sem CLAMAV_HOST (desenvolvimento ou VPS sem
memória para o clamd, de 1 a 1,5 GB) não há varredura e a ausência é registrada em log.
"""

import socket
import struct
from dataclasses import dataclass

BLOCO = 64 * 1024


class Infectado(Exception):
    def __init__(self, assinatura: str) -> None:
        super().__init__(assinatura)
        self.assinatura = assinatura


class AntivirusIndisponivel(Exception):
    pass


@dataclass(frozen=True)
class Clamd:
    host: str
    port: int = 3310
    timeout: float = 30.0

    def verificar(self, data: bytes) -> None:
        """Levanta Infectado ou AntivirusIndisponivel; retorna None se limpo."""
        try:
            with socket.create_connection((self.host, self.port), timeout=self.timeout) as s:
                s.sendall(b"zINSTREAM\0")
                for i in range(0, len(data), BLOCO):
                    bloco = data[i : i + BLOCO]
                    s.sendall(struct.pack("!I", len(bloco)) + bloco)
                s.sendall(struct.pack("!I", 0))
                resposta = b""
                while not resposta.endswith(b"\0"):
                    parte = s.recv(4096)
                    if not parte:
                        break
                    resposta += parte
        except OSError as exc:
            raise AntivirusIndisponivel(type(exc).__name__) from exc
        texto = resposta.rstrip(b"\0").decode("utf-8", "replace").strip()
        if texto.endswith(" OK"):
            return
        if texto.endswith(" FOUND"):
            raise Infectado(texto.removeprefix("stream:").removesuffix("FOUND").strip())
        raise AntivirusIndisponivel(texto[:200] or "resposta vazia")

    def ping(self) -> bool:
        try:
            with socket.create_connection((self.host, self.port), timeout=5) as s:
                s.sendall(b"zPING\0")
                return s.recv(16).startswith(b"PONG")
        except OSError:
            return False
