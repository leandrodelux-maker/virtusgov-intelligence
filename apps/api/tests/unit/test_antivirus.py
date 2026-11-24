"""Cliente INSTREAM do clamd contra um servidor FALSO local (protocolo, não assinaturas).

A validação com o ClamAV real (assinatura EICAR) está em docs/evidencias (etapa 16, Docker).
"""

import socket
import struct
import threading
from collections.abc import Iterator

import pytest

from virtusgov.security.antivirus import AntivirusIndisponivel, Clamd, Infectado

MARCADOR = b"MARCADOR-SINTETICO-DE-TESTE"


def _servidor(resposta_fixa: bytes | None = None) -> tuple[int, threading.Thread]:
    srv = socket.socket()
    srv.bind(("127.0.0.1", 0))
    srv.listen(1)
    porta = srv.getsockname()[1]

    def atender() -> None:
        conn, _ = srv.accept()
        with conn, srv:
            comando = b""
            while not comando.endswith(b"\0"):
                comando += conn.recv(1)
            if comando == b"zPING\0":
                conn.sendall(b"PONG\0")
                return
            assert comando == b"zINSTREAM\0"
            dados = b""
            while True:
                (tam,) = struct.unpack("!I", conn.recv(4, socket.MSG_WAITALL))
                if tam == 0:
                    break
                dados += conn.recv(tam, socket.MSG_WAITALL)
            if resposta_fixa is not None:
                conn.sendall(resposta_fixa)
            elif MARCADOR in dados:
                conn.sendall(b"stream: Teste.Sintetico FOUND\0")
            else:
                conn.sendall(b"stream: OK\0")

    t = threading.Thread(target=atender, daemon=True)
    t.start()
    return porta, t


@pytest.fixture
def limpo() -> Iterator[int]:
    porta, t = _servidor()
    yield porta
    t.join(timeout=5)


def test_arquivo_limpo_em_varios_blocos(limpo: int) -> None:
    Clamd("127.0.0.1", limpo).verificar(b"a" * 200_000)  # > 3 blocos de 64 KiB


def test_arquivo_infectado() -> None:
    porta, t = _servidor()
    with pytest.raises(Infectado) as exc:
        Clamd("127.0.0.1", porta).verificar(b"inicio " + MARCADOR + b" fim")
    assert exc.value.assinatura == "Teste.Sintetico"
    t.join(timeout=5)


def test_erro_do_clamd_e_servico_fora_do_ar() -> None:
    porta, t = _servidor(b"INSTREAM size limit exceeded. ERROR\0")
    with pytest.raises(AntivirusIndisponivel):
        Clamd("127.0.0.1", porta).verificar(b"x")
    t.join(timeout=5)
    fechado = socket.socket()
    fechado.bind(("127.0.0.1", 0))
    porta_livre = fechado.getsockname()[1]
    fechado.close()
    with pytest.raises(AntivirusIndisponivel):
        Clamd("127.0.0.1", porta_livre, timeout=2).verificar(b"x")


def test_ping() -> None:
    porta, t = _servidor()
    assert Clamd("127.0.0.1", porta).ping() is True
    t.join(timeout=5)
