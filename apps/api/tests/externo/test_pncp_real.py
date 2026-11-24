"""Validação REAL da API pública do PNCP (rede externa). Roda só com RUN_EXTERNAL=1.

Recorte pequeno: Goiânia (código obtido da base IBGE real), 1 dia, modalidade Dispensa (id lido
da tabela de domínio da própria fonte), com itens.
"""

import os
from datetime import date

import pytest
from sqlalchemy import Engine, text

from tests.db.conftest import limpar_dados_publicos
from virtusgov.ingestion import core, ibge, pncp

pytestmark = [
    pytest.mark.externo,
    pytest.mark.skipif(
        os.environ.get("RUN_EXTERNAL") != "1",
        reason="validação externa desligada (defina RUN_EXTERNAL=1)",
    ),
]


def test_contratacoes_e_itens_reais(ingestion_engine: Engine, admin_engine: Engine) -> None:
    limpar_dados_publicos(admin_engine)
    with admin_engine.begin() as c:
        c.execute(
            text("UPDATE public_data.sources SET status = 'ativo' WHERE code = :c"),
            {"c": ibge.SOURCE_CODE},
        )
    with ingestion_engine.connect() as c:
        fonte_ibge = core.get_fonte(c, ibge.SOURCE_CODE)
        fonte = core.get_fonte(c, pncp.SOURCE_CODE)
    cli_ibge = ibge.build_client(fonte_ibge)
    ibge.sincronizar(ingestion_engine, cli_ibge, ufs=["52"])
    cli_ibge.close()
    with admin_engine.connect() as c:
        goiania = c.execute(
            text(
                "SELECT code_ibge FROM public_data.municipalities WHERE name_normalized = 'goiania'"
            )
        ).scalar()
    client = pncp.build_client(fonte)
    try:
        dominio = client.get_json("/pncp/v1/modalidades")
        dispensa = next(m["id"] for m in dominio if m["nome"].strip() == "Dispensa")
        contagem = pncp.sincronizar(
            ingestion_engine,
            client,
            municipio_ibge=goiania,
            data_inicial=date(2025, 11, 3),
            data_final=date(2025, 11, 3),
            modalidades=[dispensa],
        )
    finally:
        client.close()
    with admin_engine.connect() as c:
        n = c.execute(text("SELECT count(*) FROM public_data.procurement_notices")).scalar()
        itens = c.execute(
            text("SELECT count(*), count(unit_price) FROM public_data.procurement_items")
        ).one()
    assert contagem.vistos > 0 and n > 0, "o recorte real deve conter contratações"
    assert itens[0] > 0
