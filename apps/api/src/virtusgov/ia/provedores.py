"""Provedores de linguagem configurados SOMENTE no servidor.

- `ProvedorAnthropic`: SDK oficial `anthropic` (Messages API, endpoint beta para o fallback
  de recusa no servidor). Sem ferramentas (`tools` nunca é enviado), saída em JSON Schema,
  esforço configurável, host fixo em lista de permissão (base URL configurável não vira SSRF).
- `ProvedorOpenAI` e `ProvedorGemini` (P23): HTTP direto (httpx2, sem SDK novo), contratos
  conferidos na documentação oficial em 24/11/2026 (docs/integrations/ia-provedores.md):
  OpenAI `POST /v1/responses` com `text.format` json_schema estrito; Gemini
  `POST /v1beta/interactions` com `response_format` application/json. Ambos com `store: false`,
  sem ferramentas, host fixo e sem seguir redirecionamentos. NÃO validados com chave real.
- Sem provedor configurado, o assistente opera em modo extrativo (sem custo, sem envio).
"""

from dataclasses import dataclass
from typing import Any, Protocol
from urllib.parse import urlsplit

import anthropic
import httpx2

from virtusgov.config import Settings
from virtusgov.ia import precos

HOSTS_ANTHROPIC = frozenset({"api.anthropic.com"})
HOST_OPENAI = "api.openai.com"
HOST_GEMINI = "generativelanguage.googleapis.com"
BETA_FALLBACK = "server-side-fallback-2026-07-01"
# Modelos com fallback de recusa no servidor (Haiku 5.5 não tem).
MODELOS_COM_FALLBACK = frozenset({"claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"})


@dataclass(frozen=True)
class RespostaProvedor:
    texto: str
    tokens_entrada: int
    tokens_saida: int
    modelo: str
    recusou: bool


class ProvedorIndisponivel(RuntimeError):
    """Falha do provedor (rede, limite, autenticação). Mensagem sem conteúdo da pergunta."""


class Provedor(Protocol):
    nome: str
    modelo: str
    max_tokens: int

    def responder(
        self, *, sistema: str, mensagem: str, esquema: dict[str, Any]
    ) -> RespostaProvedor: ...


class ProvedorAnthropic:
    nome = "anthropic"

    def __init__(
        self,
        *,
        api_key: str,
        modelo: str,
        esforco: str,
        max_tokens: int,
        timeout: float,
        base_url: str = "https://api.anthropic.com",
        http_client: anthropic.DefaultHttpxClient | None = None,
    ) -> None:
        partes = urlsplit(base_url)
        if partes.scheme != "https" or partes.hostname not in HOSTS_ANTHROPIC:
            raise ValueError("base URL do provedor fora da lista de permissão")
        if not precos.conhecido(modelo):
            raise ValueError(f"modelo {modelo!r} sem preço conhecido: limite de custo inaplicável")
        self.modelo = modelo
        self.esforco = esforco
        self.max_tokens = max_tokens
        self._client = anthropic.Anthropic(
            api_key=api_key,
            base_url=base_url,
            timeout=timeout,
            max_retries=2,
            http_client=http_client,
        )

    def responder(
        self, *, sistema: str, mensagem: str, esquema: dict[str, Any]
    ) -> RespostaProvedor:
        params: dict[str, Any] = {
            "model": self.modelo,
            "max_tokens": self.max_tokens,
            "system": sistema,
            "messages": [{"role": "user", "content": mensagem}],
            "output_config": {
                "effort": self.esforco,
                "format": {"type": "json_schema", "schema": esquema},
            },
        }
        if self.modelo in MODELOS_COM_FALLBACK:
            params |= {"betas": [BETA_FALLBACK], "fallbacks": "default"}
        try:
            r = self._client.beta.messages.create(**params)
        except anthropic.APIError as exc:
            raise ProvedorIndisponivel(f"anthropic: {type(exc).__name__}") from exc
        texto = next((b.text for b in r.content if b.type == "text"), "")
        return RespostaProvedor(
            texto=texto,
            tokens_entrada=r.usage.input_tokens,
            tokens_saida=r.usage.output_tokens,
            modelo=r.model,
            recusou=r.stop_reason == "refusal",
        )


class _ProvedorHttp:
    """Base dos adaptadores HTTP: host fixo, sem redirecionamento, erros sem conteúdo."""

    nome = ""
    host = ""

    def __init__(
        self,
        *,
        api_key: str,
        modelo: str,
        max_tokens: int,
        timeout: float,
        transport: httpx2.BaseTransport | None = None,
    ) -> None:
        if not precos.conhecido(modelo):
            raise ValueError(f"modelo {modelo!r} sem preço conhecido: limite de custo inaplicável")
        self.modelo = modelo
        self.max_tokens = max_tokens
        self._api_key = api_key
        self._client = httpx2.Client(
            base_url=f"https://{self.host}",
            timeout=httpx2.Timeout(timeout, connect=10.0),
            follow_redirects=False,
            trust_env=False,
            transport=transport,
        )

    def _post(self, caminho: str, corpo: dict[str, Any], headers: dict[str, str]) -> Any:
        try:
            r = self._client.post(caminho, json=corpo, headers=headers)
        except httpx2.HTTPError as exc:
            raise ProvedorIndisponivel(f"{self.nome}: {type(exc).__name__}") from exc
        if r.status_code >= 300:
            raise ProvedorIndisponivel(f"{self.nome}: HTTP {r.status_code}")
        try:
            return r.json()
        except ValueError as exc:
            raise ProvedorIndisponivel(f"{self.nome}: resposta não é JSON") from exc


class ProvedorOpenAI(_ProvedorHttp):
    nome = "openai"
    host = HOST_OPENAI

    def responder(
        self, *, sistema: str, mensagem: str, esquema: dict[str, Any]
    ) -> RespostaProvedor:
        dados = self._post(
            "/v1/responses",
            {
                "model": self.modelo,
                "instructions": sistema,
                "input": mensagem,
                "text": {
                    "format": {
                        "type": "json_schema",
                        "name": "resposta_assistente",
                        "schema": esquema,
                        "strict": True,
                    }
                },
                "max_output_tokens": self.max_tokens,
                "store": False,
            },
            {"Authorization": f"Bearer {self._api_key}"},
        )
        textos: list[str] = []
        recusou = False
        for item in dados.get("output") or []:
            if item.get("type") != "message":
                continue
            for parte in item.get("content") or []:
                if parte.get("type") == "output_text":
                    textos.append(parte.get("text") or "")
                elif parte.get("type") == "refusal":
                    recusou = True
        if dados.get("status") == "incomplete" and not recusou:
            motivo = (dados.get("incomplete_details") or {}).get("reason")
            recusou = motivo == "content_filter"
        uso = dados.get("usage") or {}
        return RespostaProvedor(
            texto="" if recusou else "".join(textos),
            tokens_entrada=int(uso.get("input_tokens") or 0),
            tokens_saida=int(uso.get("output_tokens") or 0),
            modelo=str(dados.get("model") or self.modelo),
            recusou=recusou,
        )


class ProvedorGemini(_ProvedorHttp):
    nome = "gemini"
    host = HOST_GEMINI

    def responder(
        self, *, sistema: str, mensagem: str, esquema: dict[str, Any]
    ) -> RespostaProvedor:
        dados = self._post(
            "/v1beta/interactions",
            {
                "model": self.modelo,
                "system_instruction": sistema,
                "input": mensagem,
                "response_format": {
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": esquema,
                },
                "generation_config": {"max_output_tokens": self.max_tokens},
                "store": False,
            },
            {"x-goog-api-key": self._api_key},
        )
        status = dados.get("status")
        if status in ("failed", "cancelled", "requires_action", "requires_continuation"):
            raise ProvedorIndisponivel(f"gemini: status {status}")
        textos = [
            parte.get("text") or ""
            for passo in dados.get("steps") or []
            if passo.get("type") == "model_output"
            for parte in passo.get("content") or []
            if parte.get("type") == "text"
        ]
        uso = dados.get("usage") or {}
        return RespostaProvedor(
            texto="".join(textos),
            tokens_entrada=int(uso.get("total_input_tokens") or 0),
            # Preço de saída do Gemini inclui os tokens de raciocínio.
            tokens_saida=int(uso.get("total_output_tokens") or 0)
            + int(uso.get("total_thought_tokens") or 0),
            modelo=str(dados.get("model") or self.modelo),
            recusou=False,
        )


def construir(settings: Settings) -> Provedor | None:
    if settings.ia_provedor == "anthropic" and settings.anthropic_api_key is not None:
        return ProvedorAnthropic(
            api_key=settings.anthropic_api_key.get_secret_value(),
            modelo=settings.ia_modelo,
            esforco=settings.ia_esforco,
            max_tokens=settings.ia_max_tokens,
            timeout=settings.ia_timeout_segundos,
        )
    if settings.ia_provedor == "openai" and settings.openai_api_key is not None:
        return ProvedorOpenAI(
            api_key=settings.openai_api_key.get_secret_value(),
            modelo=settings.ia_modelo,
            max_tokens=settings.ia_max_tokens,
            timeout=settings.ia_timeout_segundos,
        )
    if settings.ia_provedor == "gemini" and settings.gemini_api_key is not None:
        return ProvedorGemini(
            api_key=settings.gemini_api_key.get_secret_value(),
            modelo=settings.ia_modelo,
            max_tokens=settings.ia_max_tokens,
            timeout=settings.ia_timeout_segundos,
        )
    return None
