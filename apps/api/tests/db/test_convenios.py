"""Convênios CGU com fixture SINTÉTICA no formato do ConvenioDTO (valores fictícios apenas para
teste — não representam dados reais), transporte simulado e PostgreSQL 17 real."""

import json
from collections.abc import Iterator
from datetime import date, timedelta
from decimal import Decimal

import httpx2
import pytest
from sqlalchemy import Engine, text

from tests.db.cenarios import Cenario, entrar
from tests.db.conftest import limpar_dados_publicos
from tests.db.test_cgu_ingestao import CHAVE_FICTICIA
from virtusgov.ingestion import cgu, cgu_convenios, core

HOJE = date.today()
VIGENTE = {
    "id": 900001,
    "dataInicioVigencia": "2025-01-10",
    "dataFinalVigencia": (HOJE + timedelta(days=90)).isoformat(),
    "dataPublicacao": "2025-01-05",
    "dataUltimaLiberacao": "2025-06-01",
    "dimConvenio": {"numero": "TESTE-001", "objeto": "Objeto sintético de teste"},
    "situacao": "EM EXECUÇÃO",
    "convenente": {
        "cnpjFormatado": "11.804.208/0001-80",
        "nome": "Convenente de teste",
        "tipo": "Entidades Municipais",
    },
    "municipioConvenente": {"codigoIBGE": "5213400", "uf": {"sigla": "GO"}},
    "tipoInstrumento": {"descricao": "Convênio"},
    "valor": 1500000,
    "valorLiberado": 250000.10,
    "valorContrapartida": 0.1,
}
ENCERRADO = {
    **VIGENTE,
    "id": 900002,
    "dataFinalVigencia": "2024-12-31",
    "dataConclusao": "2025-01-15",
    "convenente": {"cpfFormatado": "***.123.456-**", "nome": "Pessoa física de teste"},
}


def _client(paginas: list[list[dict]]) -> object:
    def handler(req: httpx2.Request) -> httpx2.Response:
        assert req.url.params["codigoIBGE"] == "5213400"
        pagina = int(req.url.params["pagina"])
        corpo = paginas[pagina - 1] if pagina <= len(paginas) else []
        return httpx2.Response(200, content=json.dumps(corpo).encode())

    fonte = core.Fonte(
        id=None,
        code=cgu.SOURCE_CODE,  # type: ignore[arg-type]
        base_url="https://api.portaldatransparencia.gov.br/api-de-dados",
        status="ativo",
        min_interval_ms=100,
    )
    return cgu.build_client(
        fonte, CHAVE_FICTICIA, transport=httpx2.MockTransport(handler), sleep=lambda _: None
    )


@pytest.fixture
def cgu_com_municipio(ingestion_engine: Engine, admin_engine: Engine) -> Iterator[Engine]:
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
        c.execute(
            text(
                "UPDATE public_data.sources SET status = 'ativo', contract_doc = "
                "'docs/integrations/cgu.md', contract_verified_at = now() WHERE code = :c"
            ),
            {"c": cgu.SOURCE_CODE},
        )
    yield ingestion_engine
    with admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE public_data.sources SET status = 'nao_verificado', "
                "contract_doc = NULL, contract_verified_at = NULL WHERE code = :c"
            ),
            {"c": cgu.SOURCE_CODE},
        )


def test_valores_decimais_datas_e_minimizacao(
    cgu_com_municipio: Engine, admin_engine: Engine
) -> None:
    contagem = cgu_convenios.sincronizar_convenios(
        cgu_com_municipio,
        _client([[VIGENTE], [VIGENTE, ENCERRADO]]),  # type: ignore[arg-type]
        codigo_ibge="5213400",
    )
    assert contagem.vistos == 3 and contagem.novos == 2 and contagem.inalterados == 1
    with admin_engine.connect() as c:
        rows = {r.external_id: r for r in c.execute(text("SELECT * FROM public_data.agreements"))}
    assert set(rows) == {"900001", "900002"}, "repetido entre páginas gravado uma vez"
    v = rows["900001"]
    assert v.total_amount == Decimal("1500000.00")
    assert v.released_amount == Decimal("250000.10")
    assert v.counterpart_amount == Decimal("0.10")
    assert v.grantee_document == "11804208000180" and v.municipality_code == "5213400"
    assert v.validity_start == date(2025, 1, 10)
    assert rows["900002"].grantee_document is None, "CPF mascarado não é armazenado nem em parte"
    assert rows["900002"].validity_end < rows["900002"].validity_start, "dado oficial preservado"


def test_fontes_diferentes_nao_sao_fundidas(
    cgu_com_municipio: Engine, admin_engine: Engine
) -> None:
    cgu_convenios.sincronizar_convenios(
        cgu_com_municipio,
        _client([[VIGENTE]]),  # type: ignore[arg-type]
        codigo_ibge="5213400",
    )
    with admin_engine.begin() as c:
        outra = c.execute(
            text("SELECT id FROM public_data.sources WHERE code = 'transferegov'")
        ).scalar()
        c.execute(
            text(
                "INSERT INTO public_data.agreements (id, source_id, external_id, number) "
                "VALUES (gen_random_uuid(), :s, '900001', 'TESTE-001')"
            ),
            {"s": outra},
        )
        n = c.execute(
            text("SELECT count(*) FROM public_data.agreements WHERE external_id = '900001'")
        ).scalar()
    assert n == 2, "mesmo id externo em fontes diferentes permanece separado"


def test_api_convenios_vigencia_e_marcos(cgu_com_municipio: Engine, cenario: Cenario) -> None:
    cgu_convenios.sincronizar_convenios(
        cgu_com_municipio,
        _client([[VIGENTE, ENCERRADO]]),  # type: ignore[arg-type]
        codigo_ibge="5213400",
    )
    client = cenario.client()
    assert client.get("/api/v1/convenios").status_code == 401
    entrar(client, cenario.leitor_a.email)
    todos = client.get("/api/v1/convenios", params={"municipio_ibge": "5213400"}).json()
    assert {x["id_externo"] for x in todos} == {"900001", "900002"}
    vig = client.get("/api/v1/convenios", params={"vigentes": True}).json()
    assert [x["id_externo"] for x in vig] == ["900001"]
    assert vig[0]["dias_para_fim_vigencia"] == 90
    assert vig[0]["valor_liberado"] == "250000.10" and vig[0]["valor_total"] == "1500000.00"
    det = client.get(f"/api/v1/convenios/{vig[0]['id']}").json()
    assert [m["evento"] for m in det["marcos"]] == [
        "Publicação",
        "Início da vigência",
        "Última liberação",
        "Fim da vigência",
    ]
    assert "execução local" in det["observacao"]
    assert det["datas_inconsistentes"] is False
    enc = next(x for x in todos if x["id_externo"] == "900002")
    assert enc["datas_inconsistentes"] is True, "inconsistência da fonte sinalizada"
