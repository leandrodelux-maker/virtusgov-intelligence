"""Conector IBGE com fixtures REAIS (proveniência em tests/fixtures/ibge/README.md) servidas por
transporte simulado, gravando em PostgreSQL 17 real. Não valida a fonte em tempo real."""

import copy
import json
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import httpx2
import pytest
from sqlalchemy import Engine, text

from virtusgov.ingestion import core, ibge
from virtusgov.ingestion.http import NaoAutorizado, SourceClient
from virtusgov.queue import jobs

FIX = Path(__file__).resolve().parents[1] / "fixtures" / "ibge"
ESTADOS = json.loads((FIX / "estados.json").read_text(encoding="utf-8"))
MUNICIPIOS_GO = json.loads(
    (FIX / "estados-52-municipios-nivelado.json").read_text(encoding="utf-8")
)
BASE = "https://servicodados.ibge.gov.br/api/v1/localidades"


def _client(handler: Callable[[httpx2.Request], httpx2.Response]) -> SourceClient:
    return SourceClient(
        base_url=BASE,
        allowed_hosts=ibge.ALLOWED_HOSTS,
        min_interval_seconds=0,
        transport=httpx2.MockTransport(handler),
        sleep=lambda _: None,
    )


def _servidor(municipios: dict[str, list[dict[str, Any]]], log: list[str]) -> Callable[..., Any]:
    def handler(req: httpx2.Request) -> httpx2.Response:
        log.append(req.url.path)
        if req.url.path.endswith("/estados"):
            return httpx2.Response(200, json=ESTADOS)
        uf = req.url.path.split("/")[-2]
        assert req.url.params.get("view") == "nivelado"
        return httpx2.Response(200, json=municipios.get(uf, []))

    return handler


@pytest.fixture
def ingestion(ingestion_engine: Engine, admin_engine: Engine) -> Iterator[Engine]:
    """Garante a fonte IBGE ativa e limpa dados territoriais entre testes."""
    with admin_engine.begin() as c:
        c.execute(
            text("UPDATE public_data.sources SET status = 'ativo' WHERE code = :c"),
            {"c": ibge.SOURCE_CODE},
        )
        c.execute(text("UPDATE core.organizations SET municipality_code_ibge = NULL"))
        c.execute(text("DELETE FROM core.organization_municipalities"))
        c.execute(text("DELETE FROM public_data.beneficiary_aliases"))
        c.execute(text("DELETE FROM public_data.beneficiaries"))
        c.execute(text("DELETE FROM public_data.municipalities"))
        c.execute(text("DELETE FROM public_data.states"))
        c.execute(text("DELETE FROM public_data.source_records"))
        c.execute(text("DELETE FROM ingestion.checkpoints"))
    yield ingestion_engine


def _contar(engine: Engine, sql: str, **params: Any) -> int:
    with engine.connect() as c:
        return int(c.execute(text(sql), params).scalar() or 0)


def test_sincroniza_ufs_e_municipios_de_goias(ingestion: Engine, admin_engine: Engine) -> None:
    log: list[str] = []
    contagem = ibge.sincronizar(
        ingestion, _client(_servidor({"52": MUNICIPIOS_GO}, log)), ufs=["52"]
    )
    assert contagem.novos == 27 + 246 and contagem.alterados == 0
    with admin_engine.connect() as c:
        moipora = c.execute(
            text(
                "SELECT name, state_code, name_normalized FROM "
                "public_data.municipalities WHERE code_ibge = '5213400'"
            )
        ).one()
        run = c.execute(
            text(
                "SELECT status, records_new, finished_at FROM ingestion.sync_runs "
                "ORDER BY started_at DESC LIMIT 1"
            )
        ).one()
    assert moipora.name == "Moiporá" and moipora.state_code == "52"
    assert moipora.name_normalized == "moipora"
    assert run.status == "sucesso" and run.records_new == 273 and run.finished_at is not None
    assert log == ["/api/v1/localidades/estados", "/api/v1/localidades/estados/52/municipios"]


def test_reexecucao_identica_e_idempotente(ingestion: Engine) -> None:
    client = _client(_servidor({"52": MUNICIPIOS_GO}, []))
    ibge.sincronizar(ingestion, client, ufs=["52"])
    antes = _contar(ingestion, "SELECT count(*) FROM public_data.source_records")
    segunda = ibge.sincronizar(ingestion, client, ufs=["52"])
    assert segunda.novos == 0 and segunda.alterados == 0 and segunda.inalterados == 273
    assert _contar(ingestion, "SELECT count(*) FROM public_data.source_records") == antes


def test_alteracao_retroativa_gera_nova_versao(ingestion: Engine, admin_engine: Engine) -> None:
    ibge.sincronizar(ingestion, _client(_servidor({"52": MUNICIPIOS_GO}, [])), ufs=["52"])
    alterado = copy.deepcopy(MUNICIPIOS_GO)
    alvo = next(m for m in alterado if m["municipio-id"] == 5213400)
    alvo["municipio-nome"] = "Moiporá (nome alterado para teste)"
    contagem = ibge.sincronizar(ingestion, _client(_servidor({"52": alterado}, [])), ufs=["52"])
    assert contagem.alterados == 1
    with admin_engine.connect() as c:
        versoes = c.execute(
            text(
                "SELECT version, superseded_at IS NULL AS corrente FROM public_data.source_records "
                "WHERE dataset = 'municipios' AND external_key = '5213400' ORDER BY version"
            )
        ).all()
        nome = c.execute(
            text("SELECT name FROM public_data.municipalities WHERE code_ibge = '5213400'")
        ).scalar()
    assert [(v.version, v.corrente) for v in versoes] == [(1, False), (2, True)]
    assert nome == "Moiporá (nome alterado para teste)"


def test_reinicio_retoma_do_checkpoint(ingestion: Engine) -> None:
    job_id = None
    with ingestion.begin() as c:
        fonte = core.get_fonte(c, ibge.SOURCE_CODE)
        job_id = jobs.enqueue(c, ibge.JOB_TYPE, {}, source_id=fonte.id)
    log: list[str] = []
    municipios = {
        "52": MUNICIPIOS_GO,
        "53": [{**MUNICIPIOS_GO[0], "UF-id": 53, "municipio-id": 5300108}],
    }
    falhar = {"53": True}

    def handler(req: httpx2.Request) -> httpx2.Response:
        uf = req.url.path.split("/")[-2]
        if falhar.get(uf):
            return httpx2.Response(401)
        return _servidor(municipios, log)(req)

    with pytest.raises(NaoAutorizado):
        ibge.sincronizar(ingestion, _client(handler), job_id=job_id, ufs=["52", "53"])
    falhar["53"] = False
    log.clear()
    ibge.sincronizar(ingestion, _client(handler), job_id=job_id, ufs=["52", "53"])
    assert "/api/v1/localidades/estados/52/municipios" not in log, "UF concluída não é refeita"
    assert "/api/v1/localidades/estados/53/municipios" in log
    assert (
        _contar(
            ingestion,
            "SELECT count(*) FROM ingestion.sync_runs WHERE status = 'falha' "
            "AND error LIKE 'NaoAutorizado%'",
        )
        >= 1
    )


def test_fonte_nao_ativa_nao_sincroniza(ingestion: Engine, admin_engine: Engine) -> None:
    with admin_engine.begin() as c:
        c.execute(
            text("UPDATE public_data.sources SET status = 'desativado' WHERE code = :c"),
            {"c": ibge.SOURCE_CODE},
        )
    chamadas: list[str] = []
    with pytest.raises(core.FonteNaoAtiva):
        ibge.sincronizar(ingestion, _client(_servidor({}, chamadas)), ufs=["52"])
    assert chamadas == []


def test_resposta_fora_do_contrato_falha_sem_gravar(ingestion: Engine) -> None:
    ruim = [{"municipio-id": "abc", "municipio-nome": "X"}]
    with pytest.raises(Exception, match="esquema divergente"):
        ibge.sincronizar(ingestion, _client(_servidor({"52": ruim}, [])), ufs=["52"])
    assert _contar(ingestion, "SELECT count(*) FROM public_data.municipalities") == 0


def test_worker_processa_job_ibge_de_ponta_a_ponta(
    ingestion: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    import virtusgov.ingestion.registry  # noqa: F401 — registra o handler
    from virtusgov.worker.__main__ import Worker

    monkeypatch.setattr(
        ibge, "build_client", lambda fonte, **_: _client(_servidor({"52": MUNICIPIOS_GO}, []))
    )
    with ingestion.begin() as c:
        c.execute(
            text(
                "UPDATE ingestion.jobs SET status = 'cancelled' "
                "WHERE status IN ('queued','running')"
            )
        )
        fonte = core.get_fonte(c, ibge.SOURCE_CODE)
        job_id = jobs.enqueue(c, ibge.JOB_TYPE, {"ufs": ["52"]}, source_id=fonte.id)
    assert Worker(ingestion).run_once() is True
    with ingestion.connect() as c:
        status = c.execute(
            text("SELECT status FROM ingestion.jobs WHERE id = :i"), {"i": job_id}
        ).scalar()
    assert status == "succeeded"
    assert _contar(ingestion, "SELECT count(*) FROM public_data.municipalities") == 246
