"""Cliente HTTP comum dos conectores de fontes oficiais.

- Somente HTTPS e somente hosts da allowlist da fonte (anti-SSRF), inclusive em redirecionamentos.
- 401/403: falha imediata (credencial inválida não se resolve repetindo).
- 429: respeita Retry-After (limitado). 5xx/timeout/erro de rede: backoff exponencial com jitter.
- Intervalo mínimo entre requisições, limite de tamanho da resposta e circuit breaker.
"""

import json
import random
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from decimal import Decimal
from email.utils import parsedate_to_datetime
from typing import Any, BinaryIO
from urllib.parse import urljoin

import httpx2

from virtusgov import __version__

USER_AGENT = f"VirtusGov/{__version__} (+integracao de dados publicos)"
MAX_RETRY_AFTER = 300
MAX_REDIRECTS = 3


class ErroFonte(Exception):
    """Erro ao consultar uma fonte externa (mensagem sem segredos)."""


class NaoAutorizado(ErroFonte):
    pass


class NaoEncontrado(ErroFonte):
    pass


class FonteIndisponivel(ErroFonte):
    pass


class RespostaInvalida(ErroFonte):
    pass


class HostNaoPermitido(ErroFonte):
    pass


class CircuitoAberto(ErroFonte):
    pass


def parse_retry_after(value: str | None) -> float | None:
    if not value:
        return None
    value = value.strip()
    if value.isdigit():
        return float(min(int(value), MAX_RETRY_AFTER))
    try:
        moment = parsedate_to_datetime(value)
    except TypeError, ValueError:
        return None
    return float(max(0, min(MAX_RETRY_AFTER, moment.timestamp() - time.time())))


@dataclass
class SourceClient:
    base_url: str
    allowed_hosts: frozenset[str]
    min_interval_seconds: float = 1.0
    timeout_seconds: float = 30.0
    max_retries: int = 4
    max_bytes: int = 25 * 1024 * 1024
    breaker_threshold: int = 5
    breaker_cooldown_seconds: float = 300.0
    headers: Mapping[str, str] = field(default_factory=dict)
    transport: httpx2.BaseTransport | None = None
    sleep: Callable[[float], None] = time.sleep
    rng: random.Random = field(default_factory=random.SystemRandom)
    _last_request: float = field(default=0.0, init=False)
    _failures: int = field(default=0, init=False)
    _open_until: float = field(default=0.0, init=False)

    def __post_init__(self) -> None:
        self._check_url(self.base_url)
        self._http = httpx2.Client(
            timeout=httpx2.Timeout(self.timeout_seconds, connect=10.0),
            follow_redirects=False,
            headers={"User-Agent": USER_AGENT, "Accept": "application/json", **self.headers},
            transport=self.transport,
            trust_env=False,
        )

    def close(self) -> None:
        self._http.close()

    # ------------------------------------------------------------------ internos

    def _check_url(self, url: str) -> httpx2.URL:
        parsed = httpx2.URL(url)
        if parsed.scheme != "https" or parsed.host not in self.allowed_hosts:
            raise HostNaoPermitido(f"destino não permitido: {parsed.scheme}://{parsed.host}")
        return parsed

    def _throttle(self) -> None:
        wait = self._last_request + self.min_interval_seconds - time.monotonic()
        if wait > 0:
            self.sleep(wait)
        self._last_request = time.monotonic()

    def _backoff(self, attempt: int) -> float:
        return min(60.0, 2.0 ** (attempt + 1)) * self.rng.uniform(0.5, 1.0)

    def _register(self, ok: bool) -> None:
        if ok:
            self._failures = 0
            return
        self._failures += 1
        if self._failures >= self.breaker_threshold:
            self._open_until = time.monotonic() + self.breaker_cooldown_seconds

    def _read(self, response: httpx2.Response) -> bytes:
        chunks: list[bytes] = []
        size = 0
        for chunk in response.iter_bytes():
            size += len(chunk)
            if size > self.max_bytes:
                raise RespostaInvalida(f"resposta acima do limite de {self.max_bytes} bytes")
            chunks.append(chunk)
        return b"".join(chunks)

    def _send_once(self, url: str, params: Mapping[str, Any] | None) -> tuple[int, bytes, str]:
        """Executa a requisição seguindo redirecionamentos apenas para hosts permitidos."""
        current = url
        for _ in range(MAX_REDIRECTS + 1):
            self._check_url(current)
            self._throttle()
            with self._http.stream("GET", current, params=params) as response:
                if response.is_redirect:
                    location = response.headers.get("location", "")
                    current = urljoin(current, location)
                    params = None  # a URL de destino já carrega a query
                    continue
                retry_after = response.headers.get("retry-after", "")
                return response.status_code, self._read(response), retry_after
        raise RespostaInvalida("redirecionamentos em excesso")

    # ------------------------------------------------------------------ API

    def get_json(self, path: str, *, params: Mapping[str, Any] | None = None) -> Any:
        if self._open_until > time.monotonic():
            raise CircuitoAberto("fonte temporariamente suspensa após falhas consecutivas")
        url = self.base_url.rstrip("/") + "/" + path.lstrip("/")
        last_error = "falha desconhecida"
        for attempt in range(self.max_retries + 1):
            try:
                status, body, retry_after = self._send_once(url, params)
            except (httpx2.TimeoutException, httpx2.TransportError) as exc:
                last_error = f"{type(exc).__name__}"
                if attempt < self.max_retries:
                    self.sleep(self._backoff(attempt))
                    continue
                self._register(False)
                raise FonteIndisponivel(f"fonte indisponível ({last_error})") from exc

            if status in (401, 403):
                self._register(True)  # a fonte respondeu; o problema é a credencial
                raise NaoAutorizado(f"acesso negado pela fonte (HTTP {status})")
            if status == 404:
                self._register(True)
                raise NaoEncontrado("recurso não encontrado na fonte (HTTP 404)")
            if status == 429 or status >= 500:
                last_error = f"HTTP {status}"
                if attempt < self.max_retries:
                    wait = parse_retry_after(retry_after) if status == 429 else None
                    self.sleep(wait if wait is not None else self._backoff(attempt))
                    continue
                self._register(False)
                raise FonteIndisponivel(f"fonte indisponível ({last_error})")
            if status == 204:  # sem conteúdo (ex.: PNCP sem resultados no recorte)
                self._register(True)
                return None
            if not 200 <= status < 300:
                self._register(True)
                raise RespostaInvalida(f"resposta inesperada (HTTP {status})")
            try:
                data = json.loads(body, parse_float=Decimal)  # nunca float para valores
            except ValueError as exc:
                raise RespostaInvalida("resposta não é JSON válido") from exc
            self._register(True)
            return data
        raise FonteIndisponivel(f"fonte indisponível ({last_error})")

    def download(self, path: str, destino: BinaryIO) -> int:
        """Baixa um ARQUIVO (ex.: ZIP de dados abertos) em fluxo para `destino`, com as mesmas
        regras de host, redirecionamento, tentativas e limite de tamanho (`max_bytes`)."""
        if self._open_until > time.monotonic():
            raise CircuitoAberto("fonte temporariamente suspensa após falhas consecutivas")
        url = self.base_url.rstrip("/") + "/" + path.lstrip("/")
        last_error = "falha desconhecida"
        for attempt in range(self.max_retries + 1):
            destino.seek(0)
            destino.truncate()
            try:
                status, tamanho = self._download_once(url, destino)
            except (httpx2.TimeoutException, httpx2.TransportError) as exc:
                last_error = type(exc).__name__
                if attempt < self.max_retries:
                    self.sleep(self._backoff(attempt))
                    continue
                self._register(False)
                raise FonteIndisponivel(f"fonte indisponível ({last_error})") from exc
            if status in (401, 403):
                self._register(True)
                raise NaoAutorizado(f"acesso negado pela fonte (HTTP {status})")
            if status == 404:
                self._register(True)
                raise NaoEncontrado("arquivo não encontrado na fonte (HTTP 404)")
            if status == 429 or status >= 500:
                last_error = f"HTTP {status}"
                if attempt < self.max_retries:
                    self.sleep(self._backoff(attempt))
                    continue
                self._register(False)
                raise FonteIndisponivel(f"fonte indisponível ({last_error})")
            if not 200 <= status < 300:
                self._register(True)
                raise RespostaInvalida(f"resposta inesperada (HTTP {status})")
            self._register(True)
            return tamanho
        raise FonteIndisponivel(f"fonte indisponível ({last_error})")

    def _download_once(self, url: str, destino: BinaryIO) -> tuple[int, int]:
        current = url
        for _ in range(MAX_REDIRECTS + 1):
            self._check_url(current)
            self._throttle()
            with self._http.stream("GET", current, headers={"Accept": "*/*"}) as response:
                if response.is_redirect:
                    current = urljoin(current, response.headers.get("location", ""))
                    continue
                if not 200 <= response.status_code < 300:
                    return response.status_code, 0
                tamanho = 0
                for chunk in response.iter_bytes():
                    tamanho += len(chunk)
                    if tamanho > self.max_bytes:
                        raise RespostaInvalida(f"arquivo acima do limite de {self.max_bytes} bytes")
                    destino.write(chunk)
                return response.status_code, tamanho
        raise RespostaInvalida("redirecionamentos em excesso")
