"""Validação REAL (rede externa) das fontes sem chave da etapa 16. Roda só com RUN_EXTERNAL=1.

- Transferegov: 1 requisição pequena (limit=1) conferindo as colunas do contrato.
- CGU download: confere o redirecionamento oficial para host permitido e que o arquivo é ZIP
  (lê só o início; a carga completa por UF está na evidência datada da etapa 16).
"""

import os

import httpx2
import pytest

from virtusgov.ingestion import cgu_download, transferegov

pytestmark = [
    pytest.mark.externo,
    pytest.mark.skipif(
        os.environ.get("RUN_EXTERNAL") != "1",
        reason="validação externa desligada (defina RUN_EXTERNAL=1)",
    ),
]


def test_transferegov_contrato_real() -> None:
    url = f"https://{transferegov.HOST}{transferegov.PREFIXO}/plano_acao_especial"
    r = httpx2.get(
        url,
        params={
            "uf_beneficiario_plano_acao": "eq.GO",
            "select": ",".join(transferegov.COLUNAS_PLANO),
            "limit": 1,
        },
        timeout=60,
    )
    assert r.status_code == 200
    linha = r.json()[0]
    assert set(linha) == set(transferegov.COLUNAS_PLANO)
    assert linha["uf_beneficiario_plano_acao"] == "GO"


def test_cgu_download_redireciona_para_host_permitido_e_zip() -> None:
    inicio = httpx2.get(
        "https://portaldatransparencia.gov.br" + cgu_download.CAMINHO,
        follow_redirects=False,
        timeout=60,
    )
    assert inicio.status_code in (301, 302, 303, 307, 308)
    destino = httpx2.URL(inicio.headers["location"])
    assert destino.scheme == "https" and destino.host in cgu_download.HOSTS
    with httpx2.stream("GET", destino, timeout=120) as r:
        assert r.status_code == 200
        primeiros = next(r.iter_bytes(4))
    assert primeiros[:2] == b"PK", "arquivo oficial é ZIP"
