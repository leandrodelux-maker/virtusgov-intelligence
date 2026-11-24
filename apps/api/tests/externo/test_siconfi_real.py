"""Validação REAL do SICONFI (rede externa). Roda só com RUN_EXTERNAL=1."""

import os

import pytest
from sqlalchemy import Engine, text

from tests.db.conftest import limpar_dados_publicos
from virtusgov.ingestion import core, siconfi

pytestmark = [
    pytest.mark.externo,
    pytest.mark.skipif(
        os.environ.get("RUN_EXTERNAL") != "1",
        reason="validação externa desligada (defina RUN_EXTERNAL=1)",
    ),
]


def test_rreo_real_de_moipora(ingestion_engine: Engine, admin_engine: Engine) -> None:
    limpar_dados_publicos(admin_engine)
    with admin_engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO public_data.states (code, acronym, name, region_code, "
                "region_acronym, region_name) VALUES ('52','GO','Goiás','5','CO',"
                "'Centro-Oeste')"
            )
        )
        c.execute(
            text(
                "INSERT INTO public_data.municipalities (code_ibge, name, "
                "name_normalized, state_code) VALUES ('5213400','Moiporá','moipora','52')"
            )
        )
    with ingestion_engine.connect() as c:
        fonte = core.get_fonte(c, siconfi.SOURCE_CODE)
    client = siconfi.build_client(fonte)
    try:
        contagem = siconfi.sincronizar_rreo(
            ingestion_engine,
            client,
            municipio_ibge="5213400",
            exercicio=2024,
            periodo=6,
            anexo="RREO-Anexo 01",
        )
    finally:
        client.close()
    assert contagem.vistos > 100
    with admin_engine.connect() as c:
        pop = (
            c.execute(
                text(
                    "SELECT DISTINCT population FROM public_data.fiscal_observations "
                    "WHERE exercise = 2024"
                )
            )
            .scalars()
            .all()
        )
    assert len(pop) == 1 and pop[0] > 0
