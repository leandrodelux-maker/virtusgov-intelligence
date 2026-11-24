"""Provedores de linguagem configurados SOMENTE no servidor.

- `ProvedorAnthropic`: SDK oficial `anthropic` (Messages API, endpoint beta para o fallback
  de recusa no servidor). Sem ferramentas (`tools` nunca é enviado), saída em JSON Schema,
  esforço configurável, host fixo em lista de permissão (base URL configurável não vira SSRF).
- Interface `Provedor`: outros provedores (OpenAI, Gemini) entram como novos adaptadores
  depois de validar o contrato na documentação oficial (pendência P23); nada presumido aqui.
- Sem provedor configurado, o assistente opera em modo extrativo (sem custo, sem envio).
"""

from dataclasses import dataclass
from typing import Any, Protocol
from urllib.parse import urlsplit

import anthropic

from virtusgov.config import Settings
from virtusgov.ia import precos

HOSTS_ANTHROPIC = frozenset({"api.anthropic.com"})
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


def construir(settings: Settings) -> Provedor | None:
    if settings.ia_provedor == "anthropic" and settings.anthropic_api_key is not None:
        return ProvedorAnthropic(
            api_key=settings.anthropic_api_key.get_secret_value(),
            modelo=settings.ia_modelo,
            esforco=settings.ia_esforco,
            max_tokens=settings.ia_max_tokens,
            timeout=settings.ia_timeout_segundos,
        )
    return None
