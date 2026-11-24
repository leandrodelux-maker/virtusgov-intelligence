"""Ciclo completo dos alertas executado pelo worker: detectar → gerar → despachar."""

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import Engine

from virtusgov.alertas import deteccao, envio
from virtusgov.alertas.canais import Canal, CanalEmail, CanalWaha
from virtusgov.config import AppSettings
from virtusgov.logging import get_logger
from virtusgov.mail import build_mailer

JOB_TYPE = "alertas.processar"
FUSO_NEGOCIO = ZoneInfo("America/Sao_Paulo")
log = get_logger(__name__)


def canais_configurados(settings: AppSettings) -> dict[str, Canal]:
    """Só canais realmente configurados. E-mail "desativado" NÃO conta como canal: a entrega
    ficaria registrada como enviada sem ter saído do servidor."""
    canais: dict[str, Canal] = {}
    if settings.mail_backend != "desativado":
        canais["email"] = CanalEmail(build_mailer(settings))
    if settings.waha_enabled and settings.waha_base_url and settings.waha_api_key:
        canais["whatsapp"] = CanalWaha(
            base_url=settings.waha_base_url,
            api_key=settings.waha_api_key.get_secret_value(),
            session=settings.waha_session,
        )
    return canais


@dataclass
class ResultadoCiclo:
    eventos: dict[str, int] = field(default_factory=dict)
    geradas: int = 0
    envio: envio.ResultadoEnvio | None = None


def processar(
    engine: Engine,
    settings: AppSettings,
    agora: datetime,
    *,
    canais: dict[str, Canal] | None = None,
    heartbeat: Callable[[], None] = lambda: None,
) -> ResultadoCiclo:
    resultado = ResultadoCiclo()
    with engine.begin() as conn:
        resultado.eventos = deteccao.detectar(conn, hoje=agora.astimezone(FUSO_NEGOCIO).date())
    resultado.geradas = envio.gerar(engine, agora)
    heartbeat()
    canais = canais_configurados(settings) if canais is None else canais
    if not canais:
        # Entregas permanecem pendentes até haver canal configurado (nada é dado como enviado).
        log.warning("alertas_sem_canal_configurado", geradas=resultado.geradas)
        return resultado
    resultado.envio = envio.despachar(engine, canais, settings)
    return resultado
