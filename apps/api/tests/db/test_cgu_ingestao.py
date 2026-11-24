"""Conector CGU com fixtures do caso piloto (proveniência: resposta fornecida pelo usuário),
transporte SIMULADO e PostgreSQL 17 real. Não valida a API real da CGU (pendente de chave — P2)."""

import json
from collections.abc import Callable, Iterator
from decimal import Decimal
from pathlib import Path
from typing import Any

import httpx2
import pytest
from sqlalchemy import Engine, text

from tests.db.conftest import limpar_dados_publicos
from virtusgov.ingestion import cgu, core
from virtusgov.ingestion.http import ErroFonte, NaoAutorizado, SourceClient

FIX = Path(__file__).resolve().parents[1] / "fixtures" / "cgu"
EMENDAS = json.loads((FIX / "emendas-2025-71100002.json").read_text(encoding="utf-8"))
VINCULOS = json.loads((FIX / "emendas-documentos-71100002.json").read_text(encoding="utf-8"))
DOCUMENTO = json.loads(
    (FIX / "despesas-documento-257001000012025OB070620.json").read_text(encoding="utf-8")
)
CHAVE_FICTICIA = "chave-de-teste-nao-real-0001"


def _servidor(
    log: list[str], *, vinculos: list[dict[str, Any]] | None = None, status_documento: int = 200
) -> Callable[[httpx2.Request], httpx2.Response]:
    def handler(req: httpx2.Request) -> httpx2.Response:
        log.append(f"{req.url.path}?{req.url.query.decode()}")
        assert req.headers[cgu.API_KEY_HEADER] == CHAVE_FICTICIA
        pagina = int(req.url.params.get("pagina", "1"))
        if req.url.path.endswith("/emendas"):
            return httpx2.Response(200, json=EMENDAS if pagina == 1 else [])
        if "/emendas/documentos/" in req.url.path:
            return httpx2.Response(200, json=(vinculos or VINCULOS) if pagina == 1 else [])
        if "/despesas/documentos/" in req.url.path:
            return httpx2.Response(status_documento, json=DOCUMENTO)
        return httpx2.Response(404)

    return handler


def _client(handler: Callable[[httpx2.Request], httpx2.Response]) -> SourceClient:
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
def cgu_ativa(ingestion_engine: Engine, admin_engine: Engine) -> Iterator[Engine]:
    """Ativa a fonte CGU SOMENTE no banco descartável de testes."""
    limpar_dados_publicos(admin_engine)
    with admin_engine.begin() as c:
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


def test_caso_piloto_pagamento_registrado_sem_inferir_totais(
    cgu_ativa: Engine, admin_engine: Engine
) -> None:
    log: list[str] = []
    cgu.sincronizar_emendas(cgu_ativa, _client(_servidor(log)), ano=2025, codigo_emenda="71100002")
    with admin_engine.connect() as c:
        emenda = c.execute(
            text("SELECT * FROM public_data.amendments WHERE year = 2025 AND code = '71100002'")
        ).one()
        doc = c.execute(
            text(
                "SELECT * FROM public_data.financial_documents "
                "WHERE document_code = '257001000012025OB070620'"
            )
        ).one()
        vinculo = c.execute(
            text(
                "SELECT phase, issue_date FROM public_data.amendment_documents "
                "WHERE amendment_id = :a"
            ),
            {"a": emenda.id},
        ).one()
        benef = c.execute(
            text("SELECT name FROM public_data.beneficiaries WHERE cnpj = '11804208000180'")
        ).scalar()
    assert doc.phase == "pagamento"
    assert doc.amount == Decimal("227282.00")
    assert str(doc.issue_date) == "2025-12-04"
    assert doc.action == "2E89" and doc.process_number == "25000209909202519"
    assert emenda.author_name == "Bancada de Goiás"
    assert emenda.paid_amount is None, "total nacional desconhecido não vira zero"
    assert vinculo.phase == "pagamento"
    assert benef == "Fundo Municipal de Saúde de Moiporá"
    assert any("codigoEmenda=71100002" in item and "pagina=1" in item for item in log)


def test_documento_repetido_e_gravado_e_consultado_uma_vez(
    cgu_ativa: Engine, admin_engine: Engine
) -> None:
    log: list[str] = []
    cgu.sincronizar_emendas(cgu_ativa, _client(_servidor(log, vinculos=VINCULOS * 2)), ano=2025)
    assert sum("/despesas/documentos/" in item for item in log) == 1
    with admin_engine.connect() as c:
        n = c.execute(text("SELECT count(*) FROM public_data.financial_documents")).scalar()
    assert n == 1


def test_reexecucao_idempotente(cgu_ativa: Engine) -> None:
    client = _client(_servidor([]))
    cgu.sincronizar_emendas(cgu_ativa, client, ano=2025)
    segunda = cgu.sincronizar_emendas(cgu_ativa, client, ano=2025)
    assert segunda.novos == 0 and segunda.alterados == 0 and segunda.inalterados == 3


def test_fonte_nao_verificada_nao_sincroniza(ingestion_engine: Engine) -> None:
    log: list[str] = []
    with pytest.raises(core.FonteNaoAtiva):
        cgu.sincronizar_emendas(ingestion_engine, _client(_servidor(log)), ano=2025)
    assert log == []


def test_401_registra_falha_sem_vazar_chave(cgu_ativa: Engine, admin_engine: Engine) -> None:
    with pytest.raises(NaoAutorizado):
        cgu.sincronizar_emendas(cgu_ativa, _client(_servidor([], status_documento=401)), ano=2025)
    with admin_engine.connect() as c:
        erro = c.execute(
            text(
                "SELECT error FROM ingestion.sync_runs WHERE status = 'falha' "
                "ORDER BY started_at DESC LIMIT 1"
            )
        ).scalar()
    assert erro and "NaoAutorizado" in erro
    assert CHAVE_FICTICIA not in erro


def test_sem_chave_nao_cria_cliente() -> None:
    fonte = core.Fonte(
        id=None,
        code=cgu.SOURCE_CODE,
        base_url="https://x",  # type: ignore[arg-type]
        status="ativo",
        min_interval_ms=100,
    )
    with pytest.raises(ErroFonte, match="CGU_API_KEY"):
        cgu.build_client(fonte, None)
