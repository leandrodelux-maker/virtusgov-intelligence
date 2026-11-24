"""Canais e montagem de mensagens de alerta (sem rede: transporte simulado do httpx2).

O WAHA é testado só contra o contrato documentado (docs/integrations/waha.md); NÃO há
validação com instância real.
"""

import json
import uuid
from datetime import UTC, date, datetime
from types import SimpleNamespace

import httpx2
import pytest

from virtusgov.alertas.canais import CanalEmail, CanalWaha, Envio, FalhaDeEntrega
from virtusgov.alertas.envio import montar, token_descadastro
from virtusgov.alertas.processamento import canais_configurados
from virtusgov.config import AppSettings
from virtusgov.mail import MemoryMailer

ENVIO = Envio(destino="5564999990000", assunto="Assunto", corpo="Corpo", cabecalhos={})


def test_waha_segue_o_contrato_documentado() -> None:
    vistos: list[httpx2.Request] = []

    def handler(req: httpx2.Request) -> httpx2.Response:
        vistos.append(req)
        return httpx2.Response(201, json={"id": "x"})

    canal = CanalWaha(
        "https://waha.exemplo.invalid",
        "chave-secreta",
        "default",
        transport=httpx2.MockTransport(handler),
    )
    canal.enviar(ENVIO)
    req = vistos[0]
    assert req.method == "POST" and req.url.path == "/api/sendText"
    assert req.headers["X-Api-Key"] == "chave-secreta"
    corpo = json.loads(req.content)
    assert corpo == {
        "session": "default",
        "chatId": "5564999990000@c.us",
        "text": "Assunto\n\nCorpo",
    }


@pytest.mark.parametrize("resposta", [httpx2.Response(500), httpx2.Response(401)])
def test_waha_falha_sem_vazar_conteudo(resposta: httpx2.Response) -> None:
    canal = CanalWaha(
        "https://waha.exemplo.invalid",
        "chave-secreta",
        "default",
        transport=httpx2.MockTransport(lambda _: resposta),
    )
    with pytest.raises(FalhaDeEntrega) as exc:
        canal.enviar(ENVIO)
    msg = str(exc.value)
    assert msg == f"waha: HTTP {resposta.status_code}"
    assert "5564999990000" not in msg and "chave" not in msg


def test_waha_erro_de_rede_vira_falha_de_entrega() -> None:
    def handler(_: httpx2.Request) -> httpx2.Response:
        raise httpx2.ConnectError("recusado")

    canal = CanalWaha(
        "https://waha.exemplo.invalid", "k", "default", transport=httpx2.MockTransport(handler)
    )
    with pytest.raises(FalhaDeEntrega, match="ConnectError"):
        canal.enviar(ENVIO)


def test_email_repassa_cabecalhos() -> None:
    mailer = MemoryMailer()
    CanalEmail(mailer).enviar(
        Envio(destino="a@b.gov.br", assunto="S", corpo="C", cabecalhos={"Message-ID": "<1@x>"})
    )
    assert mailer.sent[0].headers == {"Message-ID": "<1@x>"}


def test_canais_configurados_ignora_email_desativado() -> None:
    assert canais_configurados(AppSettings(mail_backend="desativado")) == {}
    assert set(canais_configurados(AppSettings(mail_backend="memoria"))) == {"email"}
    with pytest.raises(ValueError, match="WAHA_ENABLED"):
        AppSettings(waha_enabled=True)


def _evento(**extra: object) -> SimpleNamespace:
    base = {
        "event_type": "emenda.documento",
        "change": "novo",
        "title": "Pagamento registrado na emenda 71100002 (2025)",
        "details": {"valor": "227282.00"},
        "reference_date": date(2025, 12, 1),
        "detected_at": datetime(2026, 11, 24, 2, 30, tzinfo=UTC),
        "source_name": "CGU — API do Portal da Transparência",
        "publisher": "Controladoria-Geral da União",
        "official_url": "https://portaldatransparencia.gov.br/despesas/pagamento/X",
        "source_record_id": uuid.UUID(int=1),
        "record_version": 1,
        "payload_hash": bytes(range(32)),
    }
    base.update(extra)
    return SimpleNamespace(**base)


def test_mensagem_em_brl_fuso_ressalvas_e_descadastro() -> None:
    settings = AppSettings(app_base_url="https://app.exemplo.gov.br", session_secret="s" * 40)
    sub = uuid.UUID(int=7)
    row = SimpleNamespace(
        id=uuid.UUID(int=9),
        subscription_id=sub,
        kind="imediata",
        channel="email",
        email="gestor@prefeitura.gov.br",
        destination=None,
        display_name="Gestora",
        timezone="America/Sao_Paulo",
        subscription_name="Emendas do FMS",
    )
    e = montar(row, [_evento()], settings)
    assert e.destino == "gestor@prefeitura.gov.br"
    assert "R$ 227.282,00" in e.corpo
    assert "detectado em 23/11/2026 23:30" in e.corpo, "02:30 UTC = 23:30 do dia anterior"
    assert "Data de referência: 01/12/2025" in e.corpo
    assert "não equivale a crédito bancário" in e.corpo and "Não constitui parecer" in e.corpo
    token = token_descadastro(settings.secret_bytes, sub)
    assert f"https://app.exemplo.gov.br/alertas/descadastrar#token={token}" in e.corpo
    assert e.cabecalhos["Message-ID"] == f"<{row.id}@alertas.virtusgov>"
    assert "000102030405060708090a0b0c0d0e0f"[:16] in e.corpo, "hash para verificação"
