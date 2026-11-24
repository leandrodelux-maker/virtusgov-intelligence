"""Geração e despacho das entregas (outbox), executados pelo worker.

Garantias:
- gerar é idempotente (UNIQUE por assinatura + dedupe_key; marca d'água por assinatura);
- cada entrega é reservada com lease e concluída com fencing, em transações próprias: uma
  falha de uma entrega não reenvia as que já foram concluídas;
- semântica "pelo menos uma vez": se o worker cair DEPOIS de entregar e ANTES de concluir, o
  lease vence e a entrega é refeita. O Message-ID é determinístico (id da entrega) para que o
  destinatário/servidor possa descartar a cópia;
- o erro registrado é só a classe/código da falha — nunca o conteúdo nem o destinatário.
"""

import hashlib
import hmac
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import Engine, text

from virtusgov.alertas import ROTULOS_EVENTO
from virtusgov.alertas.canais import Canal, Envio, FalhaDeEntrega
from virtusgov.config import AppSettings
from virtusgov.logging import get_logger

log = get_logger(__name__)

MUDANCA = {"novo": "registro novo", "alterado": "registro alterado pela fonte", "prazo": "prazo"}
RESSALVA_GERAL = (
    "Alerta informativo gerado a partir de dado oficial publicado pela fonte indicada. "
    "Não constitui parecer jurídico nem autoriza despesa. A fonte pode republicar ou corrigir "
    "o dado: confira o link oficial antes de decidir."
)
RESSALVAS_TIPO = {
    "emenda.documento": "Pagamento federal registrado não equivale a crédito bancário "
    "conciliado nem a saldo municipal.",
    "sancao.registro": "Sanções são identificadas exclusivamente por CNPJ; não há inferência "
    "por nome. Confira a vigência e o órgão sancionador na fonte.",
    "convenio.vigencia": "Prazo calculado a partir da data de fim de vigência publicada; "
    "aditivos ainda não publicados não são considerados.",
}


def token_descadastro(secret: bytes, subscription_id: uuid.UUID) -> str:
    """Token do link de descadastro (HMAC com separação de domínio). O banco guarda o hash."""
    return hmac.new(
        secret, b"alertas.descadastro:" + subscription_id.bytes, hashlib.sha256
    ).hexdigest()


def gerar(engine: Engine, agora: datetime) -> int:
    with engine.begin() as conn:
        return int(
            conn.execute(text("SELECT ingestion.alertas_gerar(:n)"), {"n": agora}).scalar_one()
        )


@dataclass
class ResultadoEnvio:
    enviados: int = 0
    falhas: int = 0
    cancelados: int = 0
    lease_perdido: int = 0


def _brl(valor: Any) -> str | None:
    try:
        d = Decimal(str(valor)).quantize(Decimal("0.01"))
    except InvalidOperation, ValueError:
        return None
    inteiro, _, centavos = f"{abs(d):,.2f}".partition(".")
    return f"{'-' if d < 0 else ''}R$ {inteiro.replace(',', '.')},{centavos}"


def _data(valor: Any) -> str:
    if not valor:
        return "não informada"
    texto = str(valor)[:10]
    ano, mes, dia = texto.split("-")
    return f"{dia}/{mes}/{ano}"


def _bloco_evento(n: int, e: Any, fuso: ZoneInfo) -> str:
    det: dict[str, Any] = e.details or {}
    linhas = [
        f"{n}. {e.title}",
        f"   Tipo: {ROTULOS_EVENTO.get(e.event_type, e.event_type)} · {MUDANCA[e.change]}",
        f"   Data de referência: {_data(e.reference_date)}",
    ]
    for campo, rotulo in (
        ("valor", "Valor"),
        ("valor_total", "Valor total"),
        ("valor_estimado", "Valor estimado"),
    ):
        if campo in det and (brl := _brl(det[campo])):
            linhas.append(f"   {rotulo}: {brl}")
    detectado = e.detected_at.astimezone(fuso).strftime("%d/%m/%Y %H:%M")
    linhas.append(f"   Fonte: {e.source_name} ({e.publisher}) — detectado em {detectado}")
    if e.official_url:
        linhas.append(f"   Link oficial: {e.official_url}")
    linhas.append(
        f"   Verificação: registro {e.source_record_id} · versão {e.record_version} · "
        f"SHA-256 {bytes(e.payload_hash).hex()[:16]}…"
    )
    return "\n".join(linhas)


def montar(row: Any, eventos: Sequence[Any], settings: AppSettings) -> Envio:
    fuso = ZoneInfo(row.timezone)
    token = token_descadastro(settings.secret_bytes, row.subscription_id)
    link_saida = f"{settings.app_base_url.rstrip('/')}/alertas/descadastrar#token={token}"
    if row.kind == "imediata":
        assunto = f"[VirtusGov] {eventos[0].title}"[:200]
        intro = f"Novo evento na assinatura “{row.subscription_name}”:"
    else:
        assunto = f"[VirtusGov] Resumo: {len(eventos)} evento(s) — {row.subscription_name}"[:200]
        intro = f"Resumo da assinatura “{row.subscription_name}” ({len(eventos)} evento(s)):"
    especificas = {RESSALVAS_TIPO[e.event_type] for e in eventos if e.event_type in RESSALVAS_TIPO}
    ressalvas = [RESSALVA_GERAL, *sorted(especificas)]
    corpo = "\n\n".join(
        [
            f"Olá, {row.display_name}.",
            intro,
            *(_bloco_evento(i, e, fuso) for i, e in enumerate(eventos, start=1)),
            "Ressalvas:\n" + "\n".join(f"- {r}" for r in ressalvas),
            f"Horários em {row.timezone}. Para deixar de receber esta assinatura: {link_saida}",
        ]
    )
    return Envio(
        destino=row.email if row.channel == "email" else row.destination,
        assunto=assunto,
        corpo=corpo,
        cabecalhos={
            "Message-ID": f"<{row.id}@alertas.virtusgov>",
            "List-Unsubscribe": f"<{link_saida}>",
            "Auto-Submitted": "auto-generated",
        },
    )


def _concluir(
    engine: Engine,
    row: Any,
    *,
    ok: bool,
    erro: str | None = None,
    cancelar: str | None = None,
) -> bool:
    with engine.begin() as conn:
        return bool(
            conn.execute(
                text("SELECT ingestion.alertas_concluir(:i, :l, :ok, :e, :c)"),
                {"i": row.id, "l": row.lease_token, "ok": ok, "e": erro, "c": cancelar},
            ).scalar_one()
        )


def despachar(
    engine: Engine,
    canais: dict[str, Canal],
    settings: AppSettings,
    *,
    limite: int = 50,
    lease_segundos: int = 300,
) -> ResultadoEnvio:
    resultado = ResultadoEnvio()
    with engine.begin() as conn:
        reservadas = conn.execute(
            text("SELECT * FROM ingestion.alertas_reservar(:l, :s)"),
            {"l": limite, "s": lease_segundos},
        ).all()
    for row in reservadas:
        canal = canais.get(row.channel)
        if canal is None:
            _concluir(engine, row, ok=False, erro="canal desativado", cancelar="canal_desativado")
            resultado.cancelados += 1
            continue
        with engine.connect() as conn:
            eventos = conn.execute(
                text(
                    """
                SELECT e.*, src.name AS source_name, src.publisher
                  FROM public_data.change_events e
                  JOIN public_data.sources src ON src.id = e.source_id
                 WHERE e.id = ANY(:ids) ORDER BY e.seq
                """
                ),
                {"ids": list(row.event_ids)},
            ).all()
        try:
            canal.enviar(montar(row, eventos, settings))
        except FalhaDeEntrega as exc:
            _concluir(engine, row, ok=False, erro=str(exc))
            resultado.falhas += 1
            log.warning("alerta_falha_entrega", entrega=str(row.id), tentativa=row.attempts)
            continue
        except Exception as exc:  # noqa: BLE001 — qualquer erro vira falha registrada
            _concluir(engine, row, ok=False, erro=type(exc).__name__)
            resultado.falhas += 1
            log.warning("alerta_erro_inesperado", entrega=str(row.id), erro=type(exc).__name__)
            continue
        if _concluir(engine, row, ok=True):
            resultado.enviados += 1
        else:
            resultado.lease_perdido += 1
            log.warning("alerta_lease_perdido", entrega=str(row.id))
    return resultado
