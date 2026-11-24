"""Transferegov — transferências especiais ("emendas PIX"): planos de ação, executores e metas.

Contrato verificado em 24/11/2026 (OpenAPI real 11.2.0 e consultas reais; docs/integrations/
transferegov.md). API PostgREST pública, sem chave:
- GET /transferenciasespeciais/plano_acao_especial?uf_beneficiario_plano_acao=eq.GO
  &select=<colunas>&order=id_plano_acao.asc&limit=N&offset=M
- GET /transferenciasespeciais/executor_especial?id_plano_acao=in.(...)&select=<colunas>
- GET /transferenciasespeciais/meta_especial?id_executor=in.(...)&select=<colunas>
- GET /transferenciasespeciais/plano_trabalho_especial?id_plano_acao=in.(...)&select=<colunas>

Minimização: SÓ as colunas abaixo são pedidas — banco, agência e conta nunca saem da fonte.
Valores chegam como número JSON e são lidos como Decimal (nunca float).
"""

import json
import uuid
from collections.abc import Callable, Iterable
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import Connection, Engine, text

from virtusgov.documentos import extrair_cnpj
from virtusgov.ids import new_id
from virtusgov.ingestion import core
from virtusgov.ingestion.http import RespostaInvalida, SourceClient

SOURCE_CODE = "transferegov"
JOB_TYPE = "transferegov.especiais"
HOST = "api.transferegov.gestao.gov.br"
PREFIXO = "/transferenciasespeciais"
PAGINA = 500
LOTE_IDS = 100
MAX_PAGINAS = 200

COLUNAS_PLANO = (
    "id_plano_acao",
    "codigo_plano_acao",
    "ano_plano_acao",
    "codigo_emenda_parlamentar_formatado_plano_acao",
    "nome_parlamentar_emenda_plano_acao",
    "cnpj_beneficiario_plano_acao",
    "nome_beneficiario_plano_acao",
    "uf_beneficiario_plano_acao",
    "situacao_plano_acao",
    "modalidade_plano_acao",
    "descricao_programacao_orcamentaria_plano_acao",
    "motivo_impedimento_plano_acao",
    "valor_custeio_plano_acao",
    "valor_investimento_plano_acao",
)
COLUNAS_EXECUTOR = (
    "id_executor",
    "id_plano_acao",
    "cnpj_executor",
    "nome_executor",
    "objeto_executor",
    "vl_custeio_executor",
    "vl_investimento_executor",
)
COLUNAS_META = (
    "id_meta",
    "id_executor",
    "sequencial_meta",
    "nome_meta",
    "desc_meta",
    "un_medida_meta",
    "qt_uniade_meta",
    "qt_meses_meta",
    "vl_custeio_emenda_especial_meta",
    "vl_investimento_emenda_especial_meta",
    "vl_custeio_recursos_proprios_meta",
    "vl_investimento_recursos_proprios_meta",
)
COLUNAS_TRABALHO = (
    "id_plano_trabalho",
    "id_plano_acao",
    "situacao_plano_trabalho",
    "data_inicio_execucao_plano_trabalho",
    "data_fim_execucao_plano_trabalho",
    "prazo_execucao_meses_plano_trabalho",
    "classificacao_orcamentaria_pt",
)


def build_client(fonte: core.Fonte, **kwargs: Any) -> SourceClient:
    return SourceClient(
        base_url=fonte.base_url or f"https://{HOST}",
        allowed_hosts=frozenset({HOST}),
        min_interval_seconds=fonte.min_interval_ms / 1000,
        timeout_seconds=60.0,
        **kwargs,
    )


def _json(valor: Any) -> Any:
    """Decimal → texto (registro bruto em JSON sem float)."""
    if isinstance(valor, Decimal):
        return str(valor)
    if isinstance(valor, dict):
        return {k: _json(v) for k, v in valor.items()}
    if isinstance(valor, list):
        return [_json(v) for v in valor]
    return valor


def _dinheiro(valor: Any) -> Decimal | None:
    if valor is None or valor == "":
        return None
    try:
        return Decimal(str(valor)).quantize(Decimal("0.01"))
    except ArithmeticError as exc:
        raise RespostaInvalida(f"valor fora do formato: {str(valor)[:30]!r}") from exc


def _lista(dados: Any, recurso: str) -> list[dict[str, Any]]:
    if not isinstance(dados, list) or not all(isinstance(x, dict) for x in dados):
        raise RespostaInvalida(f"{recurso}: resposta não é uma lista de objetos")
    return dados


def _get(client: SourceClient, recurso: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    return _lista(client.get_json(f"{PREFIXO}/{recurso}", params=params), recurso)


def _por_ids(
    client: SourceClient, recurso: str, campo: str, ids: list[int], colunas: Iterable[str]
) -> list[dict[str, Any]]:
    linhas: list[dict[str, Any]] = []
    for i in range(0, len(ids), LOTE_IDS):
        lote = ",".join(str(int(x)) for x in ids[i : i + LOTE_IDS])
        linhas += _get(
            client, recurso, {campo: f"in.({lote})", "select": ",".join(colunas), "limit": 5000}
        )
    return linhas


def _codigo_emenda(formatado: str | None) -> str | None:
    """'202639000018-ADRIANO DO BALDY' → '202639000018' (mesmo formato do código da CGU)."""
    codigo = (formatado or "").split("-", 1)[0].strip()
    return codigo if codigo.isdigit() and 8 <= len(codigo) <= 20 else None


def _gravar(
    conn: Connection,
    fonte: core.Fonte,
    run_id: uuid.UUID,
    plano: dict[str, Any],
    trabalho: dict[str, Any] | None,
    executores: list[dict[str, Any]],
) -> core.Outcome:
    payload = _json({"plano": plano, "plano_trabalho": trabalho, "executores": executores})
    rec, outcome = core.upsert_record(
        conn,
        source_id=fonte.id,
        dataset="especiais.planos_acao",
        external_key=str(plano["id_plano_acao"]),
        payload=payload,
        fetched_at=datetime.now(UTC),
        run_id=run_id,
    )
    if outcome == "inalterado":
        return outcome
    conn.execute(
        text(
            """
            INSERT INTO public_data.special_transfer_plans (id, plan_id, plan_code, year,
                amendment_code, parliamentarian, beneficiary_cnpj, beneficiary_name, uf,
                situation, modality, budget_program, impediment_reason, costing_amount,
                investment_amount, work_plan, executors, source_record_id, updated_at)
            VALUES (:id, :pid, :cod, :ano, :em, :parl, :cnpj, :nome, :uf, :sit, :mod, :prog,
                    :imp, :cus, :inv, CAST(:wp AS jsonb), CAST(:ex AS jsonb), :src, now())
            ON CONFLICT (plan_id) DO UPDATE SET plan_code = EXCLUDED.plan_code,
                year = EXCLUDED.year, amendment_code = EXCLUDED.amendment_code,
                parliamentarian = EXCLUDED.parliamentarian,
                beneficiary_cnpj = EXCLUDED.beneficiary_cnpj,
                beneficiary_name = EXCLUDED.beneficiary_name, uf = EXCLUDED.uf,
                situation = EXCLUDED.situation, modality = EXCLUDED.modality,
                budget_program = EXCLUDED.budget_program,
                impediment_reason = EXCLUDED.impediment_reason,
                costing_amount = EXCLUDED.costing_amount,
                investment_amount = EXCLUDED.investment_amount, work_plan = EXCLUDED.work_plan,
                executors = EXCLUDED.executors, source_record_id = EXCLUDED.source_record_id,
                updated_at = now()
            """
        ),
        {
            "id": new_id(),
            "pid": int(plano["id_plano_acao"]),
            "cod": plano.get("codigo_plano_acao"),
            "ano": plano.get("ano_plano_acao"),
            "em": _codigo_emenda(plano.get("codigo_emenda_parlamentar_formatado_plano_acao")),
            "parl": plano.get("nome_parlamentar_emenda_plano_acao"),
            "cnpj": extrair_cnpj(plano.get("cnpj_beneficiario_plano_acao")),
            "nome": plano.get("nome_beneficiario_plano_acao"),
            "uf": (plano.get("uf_beneficiario_plano_acao") or "").upper() or None,
            "sit": plano.get("situacao_plano_acao"),
            "mod": plano.get("modalidade_plano_acao"),
            "prog": plano.get("descricao_programacao_orcamentaria_plano_acao"),
            "imp": plano.get("motivo_impedimento_plano_acao"),
            "cus": _dinheiro(plano.get("valor_custeio_plano_acao")),
            "inv": _dinheiro(plano.get("valor_investimento_plano_acao")),
            "wp": None if trabalho is None else core_json(trabalho),
            "ex": core_json(executores),
            "src": rec,
        },
    )
    return outcome


def core_json(valor: Any) -> str:
    return json.dumps(_json(valor), ensure_ascii=False)


def sincronizar(
    engine: Engine,
    client: SourceClient,
    *,
    ufs: list[str],
    job_id: uuid.UUID | None = None,
    triggered_by: uuid.UUID | None = None,
    heartbeat: Callable[[], None] = lambda: None,
) -> core.Contagem:
    with engine.connect() as conn:
        fonte = core.get_fonte(conn, SOURCE_CODE)
        estados = conn.execute(text("SELECT code, acronym FROM public_data.states")).all()
    por_codigo = {e.code: e.acronym for e in estados}
    siglas = sorted({por_codigo.get(u, u).upper() for u in ufs})
    if not siglas or not set(siglas) <= {e.acronym for e in estados}:
        raise ValueError(f"UF inválida no recorte: {siglas}")
    contagem = core.Contagem()
    run_id = core.start_run(
        engine,
        fonte,
        "especiais.planos_acao",
        job_id=job_id,
        triggered_by=triggered_by,
        scope=",".join(siglas),
    )
    try:
        for uf in siglas:
            for pagina in range(MAX_PAGINAS):
                planos = _get(
                    client,
                    "plano_acao_especial",
                    {
                        "uf_beneficiario_plano_acao": f"eq.{uf}",
                        "select": ",".join(COLUNAS_PLANO),
                        "order": "id_plano_acao.asc",
                        "limit": PAGINA,
                        "offset": pagina * PAGINA,
                    },
                )
                if not planos:
                    break
                ids = [int(p["id_plano_acao"]) for p in planos]
                trabalhos = {
                    int(t["id_plano_acao"]): t
                    for t in _por_ids(
                        client, "plano_trabalho_especial", "id_plano_acao", ids, COLUNAS_TRABALHO
                    )
                }
                executores = _por_ids(
                    client, "executor_especial", "id_plano_acao", ids, COLUNAS_EXECUTOR
                )
                metas = _por_ids(
                    client,
                    "meta_especial",
                    "id_executor",
                    [int(e["id_executor"]) for e in executores],
                    COLUNAS_META,
                )
                metas_por_exec: dict[int, list[dict[str, Any]]] = {}
                for m in sorted(metas, key=lambda m: m.get("sequencial_meta") or 0):
                    metas_por_exec.setdefault(int(m["id_executor"]), []).append(m)
                exec_por_plano: dict[int, list[dict[str, Any]]] = {}
                for e in executores:
                    e = {**e, "cnpj_executor": extrair_cnpj(e.get("cnpj_executor"))}
                    e["metas"] = metas_por_exec.get(int(e["id_executor"]), [])
                    exec_por_plano.setdefault(int(e["id_plano_acao"]), []).append(e)
                with engine.begin() as conn:
                    for p in planos:
                        pid = int(p["id_plano_acao"])
                        contagem.registrar(
                            _gravar(
                                conn,
                                fonte,
                                run_id,
                                p,
                                trabalhos.get(pid),
                                exec_por_plano.get(pid, []),
                            )
                        )
                heartbeat()
                if len(planos) < PAGINA:
                    break
            else:
                raise RespostaInvalida(f"limite de {MAX_PAGINAS} páginas atingido")
    except Exception as exc:
        core.finish_run(engine, run_id, "falha", contagem, f"{type(exc).__name__}: {exc}")
        raise
    core.finish_run(engine, run_id, "sucesso", contagem)
    return contagem
