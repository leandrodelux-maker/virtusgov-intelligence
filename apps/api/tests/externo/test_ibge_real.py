"""Validação REAL contra a API pública do IBGE (rede externa). Roda só com RUN_EXTERNAL=1.

Consulta apenas GO (1 + 1 requisições), grava no banco de testes e confere o caso piloto.
"""

import os

import pytest
from sqlalchemy import Engine, text

from virtusgov.ingestion import core, ibge

pytestmark = [
    pytest.mark.externo,
    pytest.mark.skipif(
        os.environ.get("RUN_EXTERNAL") != "1",
        reason="validação externa desligada (defina RUN_EXTERNAL=1)",
    ),
]


def test_sincronizacao_real_de_goias(ingestion_engine: Engine, admin_engine: Engine) -> None:
    with admin_engine.begin() as c:
        c.execute(
            text("UPDATE public_data.sources SET status = 'ativo' WHERE code = :c"),
            {"c": ibge.SOURCE_CODE},
        )
    with ingestion_engine.connect() as c:
        fonte = core.get_fonte(c, ibge.SOURCE_CODE)
    client = ibge.build_client(fonte)
    try:
        contagem = ibge.sincronizar(ingestion_engine, client, ufs=["52"])
    finally:
        client.close()
    assert contagem.vistos == 27 + 246, "Goiás tem 246 municípios segundo o IBGE"
    with admin_engine.connect() as c:
        nome = c.execute(
            text("SELECT name FROM public_data.municipalities WHERE code_ibge = '5213400'")
        ).scalar()
    assert nome == "Moiporá"
