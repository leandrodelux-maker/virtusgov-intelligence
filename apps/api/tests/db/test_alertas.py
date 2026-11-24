"""Alertas no PostgreSQL 17 real com dados SINTÉTICOS (valores e objetos fictícios, só teste).

Cobre os critérios do prompt 13: retry sem duplicar envio, opt-out, fuso horário, falhas de
entrega, usuários sem acesso e "nenhum alerta de dado não confirmado".
"""

import re
import uuid
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import ProgrammingError

from tests.db.cenarios import BASE, Cenario, entrar
from tests.db.conftest import limpar_dados_publicos
from virtusgov.alertas import deteccao, envio, processamento
from virtusgov.alertas.canais import CanalEmail, Envio, FalhaDeEntrega
from virtusgov.config import AppSettings
from virtusgov.ingestion import core
from virtusgov.mail import MemoryMailer

MOIPORA, GOIANIA = "5213400", "5208707"
# Explícito: e-mail "desativado" = nenhum canal configurado (independe do ambiente do teste).
SETTINGS = AppSettings(
    app_env="test", app_base_url=BASE, session_secret="s" * 40, mail_backend="desativado"
)


@dataclass
class CanalFalso:
    """Canal de teste: registra envios e falha N vezes para assuntos que contenham a chave."""

    enviados: list[Envio] = field(default_factory=list)
    falhar: dict[str, int] = field(default_factory=dict)
    tentativas: int = 0

    def enviar(self, e: Envio) -> None:
        self.tentativas += 1
        for chave, restantes in self.falhar.items():
            if chave in e.assunto and restantes > 0:
                self.falhar[chave] = restantes - 1
                raise FalhaDeEntrega("e-mail: SMTPServerDisconnected")
        self.enviados.append(e)


@pytest.fixture
def base(cenario: Cenario, admin_engine: Engine, ingestion_engine: Engine) -> Iterator[Cenario]:
    limpar_dados_publicos(admin_engine)
    with admin_engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO public_data.states (code, acronym, name, region_code, "
                "region_acronym, region_name) VALUES ('52','GO','Goiás','5','CO','Centro-Oeste')"
            )
        )
        c.execute(
            text(
                "INSERT INTO public_data.municipalities (code_ibge, name, name_normalized, "
                "state_code) VALUES (:m,'Moiporá','moipora','52'), (:g,'Goiânia','goiania','52')"
            ),
            {"m": MOIPORA, "g": GOIANIA},
        )
        c.execute(
            text("UPDATE core.organizations SET municipality_code_ibge = :m WHERE id = :o"),
            {"m": MOIPORA, "o": cenario.org_a},
        )
    yield cenario


def _contratacao(
    engine: Engine, seq: int, *, mun: str = MOIPORA, objeto: str = "Luvas (SINTÉTICO)"
) -> uuid.UUID:
    """Grava (ou republica) uma contratação como o conector faria: registro bruto + tabela."""
    ctrl = f"01409580000138-1-{seq:06d}/2026"
    payload = {"numeroControlePNCP": ctrl, "objetoCompra": objeto, "valorTotalEstimado": "1000.50"}
    with engine.begin() as c:
        fonte = core.get_fonte(c, "pncp.consulta")
        rec, _ = core.upsert_record(
            c,
            source_id=fonte.id,
            dataset="contratacoes",
            external_key=ctrl,
            payload=payload,
            fetched_at=datetime.now(UTC),
            run_id=None,
        )
        c.execute(
            text(
                """
            INSERT INTO public_data.procurement_notices (control_number, year, sequential,
                organ_cnpj, organ_name, municipality_code, object, estimated_total,
                published_at, source_record_id)
            VALUES (:ctrl, 2026, :seq, '01409580000138', 'ÓRGÃO SINTÉTICO', :mun, :obj,
                    1000.50, now(), :rec)
            ON CONFLICT (control_number) DO UPDATE SET object = EXCLUDED.object,
                source_record_id = EXCLUDED.source_record_id
            """
            ),
            {"ctrl": ctrl, "seq": seq, "mun": mun, "obj": objeto, "rec": rec},
        )
    return rec


def _detectar(engine: Engine) -> dict[str, int]:
    with engine.begin() as c:
        return deteccao.detectar(c, hoje=date(2026, 11, 24))


def _assinar(client: TestClient, **extra: Any) -> dict[str, Any]:
    corpo = {"nome": "Compras de Moiporá", "tipos": ["pncp.contratacao"], "frequencia": "imediata"}
    corpo.update(extra)
    r = client.post("/api/v1/alertas/assinaturas", json=corpo)
    assert r.status_code == 201, r.text
    return r.json()


def _entregas(admin_engine: Engine, assinatura: str) -> list[Any]:
    with admin_engine.connect() as c:
        return c.execute(
            text(
                "SELECT * FROM workspace.alert_notifications WHERE subscription_id = :s "
                "ORDER BY created_at, id"
            ),
            {"s": assinatura},
        ).all()


def test_evento_verificavel_deduplicado_e_republicacao(
    base: Cenario, ingestion_engine: Engine, admin_engine: Engine
) -> None:
    rec = _contratacao(ingestion_engine, 1)
    assert _detectar(ingestion_engine)["pncp.contratacao"] == 1
    assert _detectar(ingestion_engine)["pncp.contratacao"] == 0, "reprocessar não duplica"
    with admin_engine.connect() as c:
        ev = c.execute(text("SELECT * FROM public_data.change_events")).one()
        fonte = c.execute(
            text("SELECT payload_hash, version FROM public_data.source_records WHERE id = :r"),
            {"r": rec},
        ).one()
    assert ev.source_record_id == rec and ev.change == "novo"
    assert bytes(ev.payload_hash) == bytes(fonte.payload_hash) and ev.record_version == 1
    assert ev.municipality_code == MOIPORA and ev.details["valor_estimado"] == "1000.50"
    # Republicação real da fonte (conteúdo diferente) → nova versão → exatamente 1 evento novo.
    _contratacao(ingestion_engine, 1, objeto="Luvas nitrílicas (SINTÉTICO)")
    assert _detectar(ingestion_engine)["pncp.contratacao"] == 1
    with admin_engine.connect() as c:
        mudancas = c.execute(
            text("SELECT change, record_version FROM public_data.change_events ORDER BY seq")
        ).all()
    assert [(m.change, m.record_version) for m in mudancas] == [("novo", 1), ("alterado", 2)]


def test_deteccao_incremental_por_marca(
    base: Cenario, ingestion_engine: Engine, admin_engine: Engine
) -> None:
    """P21: depois da 1ª varredura, só registros buscados após a marca (com 1 h de folga)."""
    _detectar(ingestion_engine)  # cria as marcas
    antigo = _contratacao(ingestion_engine, 2)
    with admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE public_data.source_records SET fetched_at = now() - interval '3 hours' "
                "WHERE id = :r"
            ),
            {"r": antigo},
        )
    _contratacao(ingestion_engine, 3)
    assert _detectar(ingestion_engine)["pncp.contratacao"] == 1, "só o registro novo"
    with admin_engine.begin() as c:
        marca = c.execute(
            text(
                "SELECT processed_until FROM public_data.change_watermarks "
                "WHERE event_type = 'pncp.contratacao'"
            )
        ).scalar_one()
        assert marca is not None
        c.execute(text("DELETE FROM public_data.change_watermarks"))
    assert _detectar(ingestion_engine)["pncp.contratacao"] == 1, "sem marca: varredura completa"


def test_dado_nao_confirmado_nao_gera_alerta(
    base: Cenario, ingestion_engine: Engine, admin_engine: Engine
) -> None:
    """Fonte inativa (CGU sem chave) não gera eventos; datas incoerentes não geram prazo."""
    with ingestion_engine.begin() as c:
        cgu = core.get_fonte(c, "cgu.api", exigir_ativa=False)
        rec, _ = core.upsert_record(
            c,
            source_id=cgu.id,
            dataset="sancoes",
            external_key="CEIS:1",
            payload={"id": 1},
            fetched_at=datetime.now(UTC),
            run_id=None,
        )
        c.execute(
            text(
                "INSERT INTO public_data.sanctions (id, source_id, registry, external_id, "
                "subject_document, source_record_id) VALUES (gen_random_uuid(), :s, 'CEIS', '1', "
                "'01409580000138', :r)"
            ),
            {"s": cgu.id, "r": rec},
        )
        for ext, ini, fim in (("A", "2026-12-31", "2026-12-14"), ("B", "2026-01-01", "2026-12-14")):
            r2, _ = core.upsert_record(
                c,
                source_id=cgu.id,
                dataset="convenios",
                external_key=ext,
                payload={"id": ext},
                fetched_at=datetime.now(UTC),
                run_id=None,
            )
            c.execute(
                text(
                    "INSERT INTO public_data.agreements (id, source_id, external_id, number, "
                    "municipality_code, validity_start, validity_end, source_record_id) VALUES "
                    "(gen_random_uuid(), :s, :e, :e, :m, :i, :f, :r)"
                ),
                {"s": cgu.id, "e": ext, "m": MOIPORA, "i": ini, "f": fim, "r": r2},
            )
    assert sum(_detectar(ingestion_engine).values()) == 0, "fonte inativa não gera alerta"
    try:
        with admin_engine.begin() as c:
            c.execute(
                text(
                    "UPDATE public_data.sources SET status = 'ativo', contract_doc = 'teste', "
                    "contract_verified_at = now() WHERE code = 'cgu.api'"
                )
            )
        contagem = _detectar(ingestion_engine)
    finally:
        with admin_engine.begin() as c:
            c.execute(
                text(
                    "UPDATE public_data.sources SET status = 'nao_verificado', contract_doc = "
                    "NULL, contract_verified_at = NULL WHERE code = 'cgu.api'"
                )
            )
    assert contagem["sancao.registro"] == 1 and contagem["convenio.registro"] == 2
    # Só o convênio B (datas coerentes, fim em 20 dias) gera prazo, no limiar de 30 dias.
    assert contagem["convenio.vigencia"] == 1
    with admin_engine.connect() as c:
        prazo = c.execute(
            text("SELECT * FROM public_data.change_events WHERE event_type = 'convenio.vigencia'")
        ).one()
        incoerente = c.execute(
            text(
                "SELECT details FROM public_data.change_events WHERE event_type = "
                "'convenio.registro' AND subject_code = 'A'"
            )
        ).scalar_one()
    assert prazo.subject_code == "B" and prazo.details["limiar_dias"] == 30
    assert incoerente["datas_inconsistentes"] is True


def test_retry_nao_duplica_envio_e_lease_tem_fencing(
    base: Cenario, ingestion_engine: Engine, admin_engine: Engine
) -> None:
    client = base.client()
    entrar(client, base.admin_a.email)
    sub = _assinar(client)
    _contratacao(ingestion_engine, 1, objeto="Luvas (SINTÉTICO)")
    _contratacao(ingestion_engine, 2, objeto="Seringas (SINTÉTICO)")
    canal = CanalFalso(falhar={"Seringas": 1})
    agora = datetime.now(UTC)
    r1 = processamento.processar(ingestion_engine, SETTINGS, agora, canais={"email": canal})
    assert r1.geradas == 2 and r1.envio is not None
    assert (r1.envio.enviados, r1.envio.falhas) == (1, 1)
    entregas = {e.status: e for e in _entregas(admin_engine, sub["id"])}
    falha = entregas["falha_temporaria"]
    assert falha.attempts == 1 and falha.next_attempt_at > agora
    assert falha.last_error == "e-mail: SMTPServerDisconnected", "só a classe do erro"
    # Reexecução imediata: nada novo é gerado e nada é reenviado (a falha ainda não venceu).
    r2 = processamento.processar(ingestion_engine, SETTINGS, agora, canais={"email": canal})
    assert r2.geradas == 0 and r2.envio is not None and r2.envio.enviados == 0
    assert canal.tentativas == 2
    with admin_engine.begin() as c:
        c.execute(
            text("UPDATE workspace.alert_notifications SET next_attempt_at = now() WHERE id = :i"),
            {"i": falha.id},
        )
    r3 = processamento.processar(ingestion_engine, SETTINGS, agora, canais={"email": canal})
    assert r3.envio is not None and r3.envio.enviados == 1
    assunto = sorted(e.assunto for e in canal.enviados)
    assert len(assunto) == 2 and any("Luvas" in a for a in assunto), "cada uma uma vez"
    assert all(e.status == "enviado" for e in _entregas(admin_engine, sub["id"]))
    # Fencing: um worker cujo lease venceu não conclui a entrega retomada por outro.
    _contratacao(ingestion_engine, 3)
    _detectar(ingestion_engine)
    envio.gerar(ingestion_engine, agora)
    with ingestion_engine.begin() as c:
        antigo = c.execute(text("SELECT * FROM ingestion.alertas_reservar(10, 300)")).one()
    with admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE workspace.alert_notifications SET lease_until = now() - interval '1 s' "
                "WHERE id = :i"
            ),
            {"i": antigo.id},
        )
    with ingestion_engine.begin() as c:
        novo = c.execute(text("SELECT * FROM ingestion.alertas_reservar(10, 300)")).one()
        assert novo.id == antigo.id and novo.lease_token != antigo.lease_token
        assert novo.attempts == 2
        obsoleto = c.execute(
            text("SELECT ingestion.alertas_concluir(:i, :l, true, NULL, NULL)"),
            {"i": antigo.id, "l": antigo.lease_token},
        ).scalar_one()
        valido = c.execute(
            text("SELECT ingestion.alertas_concluir(:i, :l, true, NULL, NULL)"),
            {"i": novo.id, "l": novo.lease_token},
        ).scalar_one()
    assert obsoleto is False and valido is True


def test_falhas_esgotadas_e_canal_sem_configuracao(
    base: Cenario, ingestion_engine: Engine, admin_engine: Engine
) -> None:
    client = base.client()
    entrar(client, base.admin_a.email)
    sub = _assinar(client)
    _contratacao(ingestion_engine, 1)
    agora = datetime.now(UTC)
    # Sem canal configurado (e-mail "desativado"): a entrega fica pendente, nunca "enviada".
    r = processamento.processar(ingestion_engine, SETTINGS, agora)
    assert r.geradas == 1 and r.envio is None
    assert _entregas(admin_engine, sub["id"])[0].status == "pendente"
    canal = CanalFalso(falhar={"Luvas": 99})
    for _ in range(5):
        with admin_engine.begin() as c:
            c.execute(text("UPDATE workspace.alert_notifications SET next_attempt_at = now()"))
        processamento.processar(ingestion_engine, SETTINGS, agora, canais={"email": canal})
    final = _entregas(admin_engine, sub["id"])[0]
    assert final.status == "falhou" and final.attempts == 5 and canal.enviados == []
    with admin_engine.begin() as c:
        c.execute(text("UPDATE workspace.alert_notifications SET next_attempt_at = now()"))
    processamento.processar(ingestion_engine, SETTINGS, agora, canais={"email": canal})
    assert canal.tentativas == 5, "falha definitiva não é retentada"


def test_descadastro_pelo_link_sem_login(
    base: Cenario, ingestion_engine: Engine, admin_engine: Engine
) -> None:
    client = base.client()
    entrar(client, base.admin_a.email)
    sub = _assinar(client)
    _contratacao(ingestion_engine, 1)
    mailer = MemoryMailer()
    agora = datetime.now(UTC)
    processamento.processar(ingestion_engine, SETTINGS, agora, canais={"email": CanalEmail(mailer)})
    msg = mailer.sent[-1]
    assert msg.to == base.admin_a.email
    assert msg.headers["List-Unsubscribe"].startswith(f"<{BASE}/alertas/descadastrar#token=")
    assert "não constitui parecer jurídico" in msg.body.lower()
    token = re.search(r"#token=([0-9a-f]{64})", msg.body)
    assert token
    # Um evento ainda não enviado fica pendente quando o usuário descadastra.
    _contratacao(ingestion_engine, 2)
    _detectar(ingestion_engine)
    envio.gerar(ingestion_engine, agora)
    anonimo = base.client()
    assert anonimo.post("/api/v1/alertas/descadastrar", json={"token": "0" * 64}).status_code == 404
    r = anonimo.post("/api/v1/alertas/descadastrar", json={"token": token.group(1)})
    assert r.status_code == 200 and r.json()["descadastrado"] is True
    assert anonimo.post("/api/v1/alertas/descadastrar", json={"token": token.group(1)}).json()[
        "descadastrado"
    ], "idempotente"
    estados = [(e.status, e.cancel_reason) for e in _entregas(admin_engine, sub["id"])]
    assert estados == [("enviado", None), ("cancelado", "descadastrado")]
    _contratacao(ingestion_engine, 3)
    assert processamento.processar(ingestion_engine, SETTINGS, agora).geradas == 0
    lista = client.get("/api/v1/alertas/assinaturas").json()
    assert lista[0]["ativa"] is False and lista[0]["descadastrada_em"] is not None
    reativar = client.patch(f"/api/v1/alertas/assinaturas/{sub['id']}", json={"ativa": True})
    assert reativar.status_code == 409


def test_resumo_respeita_fuso_e_hora_local(
    base: Cenario, ingestion_engine: Engine, admin_engine: Engine
) -> None:
    client = base.client()
    entrar(client, base.admin_a.email)
    sp = _assinar(client, nome="Resumo SP", frequencia="diaria", hora_envio=8)
    am = _assinar(
        client, nome="Resumo Manaus", frequencia="diaria", hora_envio=8, fuso="America/Manaus"
    )
    _contratacao(ingestion_engine, 1)
    _detectar(ingestion_engine)
    dia = datetime(2026, 11, 24, tzinfo=UTC)
    assert envio.gerar(ingestion_engine, dia.replace(hour=10, minute=30)) == 0  # 07:30 em SP
    assert envio.gerar(ingestion_engine, dia.replace(hour=11, minute=5)) == 1  # 08:05 SP
    assert [e.dedupe_key for e in _entregas(admin_engine, sp["id"])] == ["resumo:diaria:2026-11-24"]
    assert _entregas(admin_engine, am["id"]) == [], "07:05 em Manaus: ainda não"
    assert envio.gerar(ingestion_engine, dia.replace(hour=12, minute=1)) == 1  # 08:01 Manaus
    # Novo evento às 23:30 de SP (02:30 UTC do dia 25): o resumo do dia 24 já saiu → espera.
    _contratacao(ingestion_engine, 2)
    _detectar(ingestion_engine)
    assert envio.gerar(ingestion_engine, datetime(2026, 11, 25, 2, 30, tzinfo=UTC)) == 0
    assert envio.gerar(ingestion_engine, datetime(2026, 11, 25, 12, 1, tzinfo=UTC)) == 2
    chaves = [e.dedupe_key for e in _entregas(admin_engine, sp["id"])]
    assert chaves == ["resumo:diaria:2026-11-24", "resumo:diaria:2026-11-25"]
    mailer = MemoryMailer()
    envio.despachar(ingestion_engine, {"email": CanalEmail(mailer)}, SETTINGS)
    corpos = {m.subject: m.body for m in mailer.sent}
    manaus = next(b for s, b in corpos.items() if "Resumo Manaus" in s)
    assert "Horários em America/Manaus" in manaus


def test_usuario_sem_acesso_e_isolamento_entre_organizacoes(
    base: Cenario, ingestion_engine: Engine, admin_engine: Engine
) -> None:
    leitor = base.client()
    entrar(leitor, base.leitor_a.email)
    sub = _assinar(leitor)  # leitor também pode assinar (alertas.receber)
    _contratacao(ingestion_engine, 1)
    _detectar(ingestion_engine)
    envio.gerar(ingestion_engine, datetime.now(UTC))
    with admin_engine.begin() as c:
        c.execute(
            text(
                "UPDATE core.memberships SET status = 'suspenso' WHERE user_id = :u "
                "AND organization_id = :o"
            ),
            {"u": base.leitor_a.id, "o": base.org_a},
        )
    canal = CanalFalso()
    envio.despachar(ingestion_engine, {"email": canal}, SETTINGS)
    assert canal.tentativas == 0
    assert [(e.status, e.cancel_reason) for e in _entregas(admin_engine, sub["id"])] == [
        ("cancelado", "sem_acesso")
    ]
    _contratacao(ingestion_engine, 2)
    _detectar(ingestion_engine)
    assert envio.gerar(ingestion_engine, datetime.now(UTC)) == 0, "sem acesso, sem alertas"
    with admin_engine.begin() as c:
        c.execute(
            text("UPDATE core.memberships SET status = 'ativo' WHERE user_id = :u"),
            {"u": base.leitor_a.id},
        )
    assert envio.gerar(ingestion_engine, datetime.now(UTC)) == 0, "período sem acesso não volta"
    # Isolamento: B não vê nem altera assinaturas de A; admin de A não vê as do leitor,
    # mas vê o registro de entregas da organização (auditoria.ler).
    admin_b = base.client()
    entrar(admin_b, base.admin_b.email)
    assert admin_b.get("/api/v1/alertas/assinaturas").json() == []
    assert admin_b.get("/api/v1/alertas/entregas").json() == []
    alvo = f"/api/v1/alertas/assinaturas/{sub['id']}"
    assert admin_b.patch(alvo, json={"ativa": False}).status_code == 404
    assert admin_b.delete(alvo).status_code == 404
    admin_a = base.client()
    entrar(admin_a, base.admin_a.email)
    assert admin_a.get("/api/v1/alertas/assinaturas").json() == []
    assert len(admin_a.get("/api/v1/alertas/entregas").json()) == 1
    eventos_b = admin_b.get("/api/v1/alertas/eventos").json()
    assert eventos_b == [], "B não tem cobertura em Moiporá"
    eventos_a = admin_a.get("/api/v1/alertas/eventos").json()
    assert len(eventos_a) == 2 and eventos_a[0]["verificacao"]["versao"] == 1


def test_relatorio_por_periodo_com_fontes_e_ressalvas(
    base: Cenario, ingestion_engine: Engine, admin_engine: Engine
) -> None:
    _contratacao(ingestion_engine, 1)
    _contratacao(ingestion_engine, 2, mun=GOIANIA)  # fora da cobertura de A
    _detectar(ingestion_engine)
    client = base.client()
    entrar(client, base.admin_a.email)
    hoje = datetime.now(UTC).date()
    params = {"inicio": (hoje - timedelta(days=1)).isoformat(), "fim": hoje.isoformat()}
    r1 = client.get("/api/v1/relatorios/alertas", params=params)
    assert r1.status_code == 200, r1.text
    rel = r1.json()
    contagem = {c["tipo"]: c["quantidade"] for c in rel["eventos_por_tipo"]}
    assert contagem["pncp.contratacao"] == 1 and len(rel["eventos"]) == 1
    assert any("CGU" in r and "não está ativa" in r for r in rel["ressalvas"])
    assert any("parecer jurídico" in r for r in rel["ressalvas"])
    assert {f["codigo"] for f in rel["fontes"]} == {"cgu.api", "pncp.consulta"}
    r2 = client.get("/api/v1/relatorios/alertas", params=params).json()
    assert r2["sha256"] == rel["sha256"], "mesma consulta → mesmo conteúdo"
    csv = client.get("/api/v1/relatorios/alertas.csv", params=params)
    assert csv.status_code == 200 and csv.headers["content-type"].startswith("text/csv")
    texto = csv.content.decode("utf-8-sig")
    assert "Ressalvas" in texto and "SHA-256" in texto and "SINTÉTICO" in texto
    with admin_engine.connect() as c:
        n = c.execute(
            text("SELECT count(*) FROM workspace.report_runs WHERE organization_id = :o"),
            {"o": base.org_a},
        ).scalar()
    assert n == 3
    invalido = {"inicio": hoje.isoformat(), "fim": (hoje - timedelta(days=1)).isoformat()}
    assert client.get("/api/v1/relatorios/alertas", params=invalido).status_code == 422


def test_validacoes_de_assinatura_e_whatsapp(base: Cenario) -> None:
    client = base.client()
    entrar(client, base.admin_a.email)
    url = "/api/v1/alertas/assinaturas"
    ok = {"nome": "Teste", "tipos": ["pncp.contratacao"], "frequencia": "imediata"}
    assert client.post(url, json={**ok, "fuso": "Marte/Base"}).status_code == 422
    assert client.post(url, json={**ok, "tipos": ["inventado"]}).status_code == 422
    assert client.post(url, json={**ok, "municipio_ibge": "9999999"}).status_code == 422
    zap = {**ok, "canal": "whatsapp", "telefone": "5564999990000", "consentimento_whatsapp": True}
    r = client.post(url, json=zap)
    assert r.status_code == 422 and r.json()["codigo"] == "canal_indisponivel"
    com_waha = base.client(
        waha_enabled=True, waha_base_url="https://waha.exemplo.invalid", waha_api_key="k" * 24
    )
    entrar(com_waha, base.admin_a.email)
    sem_consentimento = {**zap, "consentimento_whatsapp": False}
    assert com_waha.post(url, json=sem_consentimento).status_code == 422
    criado = com_waha.post(url, json=zap)
    assert criado.status_code == 201 and criado.json()["telefone_final"] == "0000"
    assert "5564999990000" not in criado.text, "telefone completo não volta na API"


def test_worker_nao_le_dados_privados_diretamente(base: Cenario, ingestion_engine: Engine) -> None:
    """O papel do worker só usa as funções de alertas; ler a tabela privada é negado."""
    with ingestion_engine.connect() as c, pytest.raises(ProgrammingError) as exc:
        c.execute(text("SELECT count(*) FROM workspace.alert_subscriptions"))
    assert isinstance(exc.value.orig, psycopg.errors.InsufficientPrivilege)
