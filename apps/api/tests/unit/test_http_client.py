"""Cliente HTTP dos conectores com transporte SIMULADO (não valida a fonte real)."""

import json
from collections.abc import Callable

import httpx2
import pytest

from virtusgov.ingestion import http

BASE = "https://dados.exemplo.gov.br/api"


def make_client(
    handler: Callable[[httpx2.Request], httpx2.Response], **kwargs: object
) -> tuple[http.SourceClient, list[float]]:
    sleeps: list[float] = []
    client = http.SourceClient(
        base_url=BASE,
        allowed_hosts=frozenset({"dados.exemplo.gov.br"}),
        min_interval_seconds=0,
        transport=httpx2.MockTransport(handler),
        sleep=sleeps.append,
        **kwargs,  # type: ignore[arg-type]
    )
    return client, sleeps


def test_json_ok_com_user_agent_generico() -> None:
    seen: list[httpx2.Request] = []

    def handler(req: httpx2.Request) -> httpx2.Response:
        seen.append(req)
        return httpx2.Response(200, json=[{"id": 1}])

    client, _ = make_client(handler)
    assert client.get_json("/estados", params={"orderBy": "nome"}) == [{"id": 1}]
    assert seen[0].url.params["orderBy"] == "nome"
    assert seen[0].headers["user-agent"].startswith("VirtusGov/")


def test_429_respeita_retry_after_e_tenta_de_novo() -> None:
    calls = iter(
        [
            httpx2.Response(429, headers={"Retry-After": "7"}),
            httpx2.Response(200, json={"ok": True}),
        ]
    )
    client, sleeps = make_client(lambda req: next(calls))
    assert client.get_json("/x") == {"ok": True}
    assert 7 in sleeps


def test_401_e_403_nao_repetem() -> None:
    for status in (401, 403):
        count = 0

        def handler(req: httpx2.Request, s: int = status) -> httpx2.Response:
            nonlocal count
            count += 1
            return httpx2.Response(s)

        client, _ = make_client(handler)
        with pytest.raises(http.NaoAutorizado):
            client.get_json("/x")
        assert count == 1


def test_5xx_repete_com_backoff_e_desiste() -> None:
    count = 0

    def handler(req: httpx2.Request) -> httpx2.Response:
        nonlocal count
        count += 1
        return httpx2.Response(503)

    client, sleeps = make_client(handler, max_retries=3)
    with pytest.raises(http.FonteIndisponivel):
        client.get_json("/x")
    assert count == 4
    assert len([s for s in sleeps if s > 0]) == 3


def test_timeout_vira_fonte_indisponivel() -> None:
    def handler(req: httpx2.Request) -> httpx2.Response:
        raise httpx2.ReadTimeout("tempo esgotado", request=req)

    client, _ = make_client(handler, max_retries=1)
    with pytest.raises(http.FonteIndisponivel):
        client.get_json("/x")


def test_redirect_para_host_fora_da_allowlist_e_bloqueado() -> None:
    def handler(req: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(302, headers={"Location": "https://169.254.169.254/latest"})

    client, _ = make_client(handler)
    with pytest.raises(http.HostNaoPermitido):
        client.get_json("/x")


def test_redirect_no_mesmo_host_e_seguido() -> None:
    def handler(req: httpx2.Request) -> httpx2.Response:
        if req.url.path.endswith("/antigo"):
            return httpx2.Response(301, headers={"Location": f"{BASE}/novo"})
        return httpx2.Response(200, json={"ok": 1})

    client, _ = make_client(handler)
    assert client.get_json("/antigo") == {"ok": 1}


def test_base_http_sem_tls_e_rejeitada() -> None:
    with pytest.raises(http.HostNaoPermitido):
        http.SourceClient(
            base_url="http://dados.exemplo.gov.br",
            allowed_hosts=frozenset({"dados.exemplo.gov.br"}),
        )


def test_resposta_acima_do_limite_e_recusada() -> None:
    big = json.dumps(["x" * 1000] * 50).encode()
    client, _ = make_client(lambda req: httpx2.Response(200, content=big), max_bytes=10_000)
    with pytest.raises(http.RespostaInvalida, match="limite"):
        client.get_json("/x")


def test_json_invalido_e_recusado() -> None:
    client, _ = make_client(lambda req: httpx2.Response(200, content=b"<html>erro</html>"))
    with pytest.raises(http.RespostaInvalida):
        client.get_json("/x")


def test_circuit_breaker_abre_apos_falhas_consecutivas() -> None:
    count = 0

    def handler(req: httpx2.Request) -> httpx2.Response:
        nonlocal count
        count += 1
        return httpx2.Response(500)

    client, _ = make_client(handler, max_retries=0, breaker_threshold=2)
    for _ in range(2):
        with pytest.raises(http.FonteIndisponivel):
            client.get_json("/x")
    with pytest.raises(http.CircuitoAberto):
        client.get_json("/x")
    assert count == 2, "com o circuito aberto não há nova requisição"


def test_retry_after_em_data_http_e_limitado() -> None:
    assert http.parse_retry_after("120") == 120
    assert http.parse_retry_after("99999") == http.MAX_RETRY_AFTER
    assert http.parse_retry_after("lixo") is None
    assert http.parse_retry_after("Wed, 21 Oct 2015 07:28:00 GMT") == 0


def test_numeros_decimais_viram_decimal_sem_float() -> None:
    from decimal import Decimal

    client, _ = make_client(
        lambda req: httpx2.Response(200, content=b'{"valor": 227282.10, "qtd": 3, "x": 0.1}')
    )
    data = client.get_json("/x")
    assert data["valor"] == Decimal("227282.10") and isinstance(data["valor"], Decimal)
    assert data["qtd"] == 3 and isinstance(data["qtd"], int)
    assert data["x"] + Decimal("0.2") == Decimal("0.3")


def test_204_sem_conteudo_retorna_none() -> None:
    client, _ = make_client(lambda req: httpx2.Response(204))
    assert client.get_json("/x") is None
