"""Adaptadores OpenAI e Gemini (P23) com transporte SIMULADO.

O formato das respostas segue os exemplos da documentação oficial consultada em 24/11/2026.
Isto valida o CONTRATO, não o provedor real (sem chave/autorização de custo: pendência P25).
"""

import json
from typing import Any

import httpx2
import pytest

from virtusgov.config import Settings
from virtusgov.ia import provedores
from virtusgov.ia.provedores import ProvedorGemini, ProvedorIndisponivel, ProvedorOpenAI

ESQUEMA = {
    "type": "object",
    "properties": {"afirmacoes": {"type": "array", "items": {"type": "string"}}},
    "required": ["afirmacoes"],
    "additionalProperties": False,
}
CHAVE = "chave-ficticia-de-teste"


def _transporte(
    resposta: dict[str, Any] | None, capturas: list[httpx2.Request], status: int = 200
) -> Any:
    def handler(req: httpx2.Request) -> httpx2.Response:
        capturas.append(req)
        return httpx2.Response(status, json=resposta or {"error": {"message": "falha"}})

    return httpx2.MockTransport(handler)


def test_openai_requisicao_e_resposta() -> None:
    capt: list[httpx2.Request] = []
    resposta = {
        "id": "resp_teste",
        "object": "response",
        "status": "completed",
        "model": "gpt-6.2-sol",
        "output": [
            {
                "type": "message",
                "role": "assistant",
                "content": [{"type": "output_text", "text": '{"afirmacoes": ["ok"]}'}],
            }
        ],
        "usage": {"input_tokens": 120, "output_tokens": 30, "total_tokens": 150},
    }
    p = ProvedorOpenAI(
        api_key=CHAVE, modelo="gpt-6.2-sol", max_tokens=500, timeout=5,
        transport=_transporte(resposta, capt),
    )  # fmt: skip
    r = p.responder(sistema="SISTEMA", mensagem="PERGUNTA", esquema=ESQUEMA)
    req = capt[0]
    corpo = json.loads(req.content)
    assert req.url == "https://api.openai.com/v1/responses"
    assert req.headers["authorization"] == f"Bearer {CHAVE}"
    assert corpo["instructions"] == "SISTEMA" and corpo["input"] == "PERGUNTA"
    assert corpo["text"]["format"] == {
        "type": "json_schema",
        "name": "resposta_assistente",
        "schema": ESQUEMA,
        "strict": True,
    }
    assert corpo["store"] is False and "tools" not in corpo
    assert corpo["max_output_tokens"] == 500
    assert r.texto == '{"afirmacoes": ["ok"]}' and r.recusou is False
    assert (r.tokens_entrada, r.tokens_saida, r.modelo) == (120, 30, "gpt-6.2-sol")


def test_openai_recusa_e_erro_sem_vazar_conteudo() -> None:
    recusa = {
        "status": "completed",
        "model": "gpt-6.2-sol",
        "output": [
            {"type": "message", "content": [{"type": "refusal", "refusal": "Não posso ajudar."}]}
        ],
        "usage": {"input_tokens": 10, "output_tokens": 5},
    }
    p = ProvedorOpenAI(
        api_key=CHAVE, modelo="gpt-6.2-sol", max_tokens=10, timeout=5,
        transport=_transporte(recusa, []),
    )  # fmt: skip
    r = p.responder(sistema="S", mensagem="M", esquema=ESQUEMA)
    assert r.recusou is True and r.texto == ""
    falha = ProvedorOpenAI(
        api_key=CHAVE, modelo="gpt-6.2-sol", max_tokens=10, timeout=5,
        transport=_transporte(None, [], status=401),
    )  # fmt: skip
    with pytest.raises(ProvedorIndisponivel) as exc:
        falha.responder(sistema="S", mensagem="PERGUNTA SIGILOSA", esquema=ESQUEMA)
    assert str(exc.value) == "openai: HTTP 401" and CHAVE not in str(exc.value)


def test_gemini_requisicao_e_resposta() -> None:
    capt: list[httpx2.Request] = []
    resposta = {
        "id": "v1_teste",
        "object": "interaction",
        "model": "gemini-3.8-flash",
        "status": "completed",
        "steps": [
            {"type": "model_output", "content": [{"type": "text", "text": '{"afirmacoes": []}'}]}
        ],
        "usage": {"total_input_tokens": 7, "total_output_tokens": 23, "total_thought_tokens": 49},
    }
    p = ProvedorGemini(
        api_key=CHAVE, modelo="gemini-3.8-flash", max_tokens=800, timeout=5,
        transport=_transporte(resposta, capt),
    )  # fmt: skip
    r = p.responder(sistema="SISTEMA", mensagem="PERGUNTA", esquema=ESQUEMA)
    req = capt[0]
    corpo = json.loads(req.content)
    assert req.url == "https://generativelanguage.googleapis.com/v1beta/interactions"
    assert req.headers["x-goog-api-key"] == CHAVE
    assert corpo["system_instruction"] == "SISTEMA" and corpo["input"] == "PERGUNTA"
    assert corpo["response_format"] == {
        "type": "text",
        "mime_type": "application/json",
        "schema": ESQUEMA,
    }
    assert corpo["generation_config"] == {"max_output_tokens": 800}
    assert corpo["store"] is False and "tools" not in corpo
    assert r.texto == '{"afirmacoes": []}'
    assert (r.tokens_entrada, r.tokens_saida) == (7, 23 + 49), "raciocínio é cobrado como saída"


def test_gemini_status_de_falha() -> None:
    p = ProvedorGemini(
        api_key=CHAVE, modelo="gemini-3.8-flash", max_tokens=10, timeout=5,
        transport=_transporte({"status": "failed", "steps": []}, []),
    )  # fmt: skip
    with pytest.raises(ProvedorIndisponivel, match="status failed"):
        p.responder(sistema="S", mensagem="M", esquema=ESQUEMA)


def test_modelo_sem_preco_e_configuracao_exige_chave() -> None:
    with pytest.raises(ValueError, match="sem preço"):
        ProvedorOpenAI(api_key=CHAVE, modelo="modelo-inexistente", max_tokens=10, timeout=5)
    base = {"database_url": "postgresql+psycopg://u:p@h/db"}
    with pytest.raises(ValueError, match="GEMINI_API_KEY"):
        Settings(**base, ia_provedor="gemini")  # type: ignore[arg-type]
    s = Settings(  # type: ignore[arg-type]
        **base, ia_provedor="openai", ia_modelo="gpt-6.2-sol", openai_api_key=CHAVE
    )
    assert isinstance(provedores.construir(s), ProvedorOpenAI)
    s = Settings(  # type: ignore[arg-type]
        **base, ia_provedor="gemini", ia_modelo="gemini-3.8-flash", gemini_api_key=CHAVE
    )
    assert isinstance(provedores.construir(s), ProvedorGemini)
