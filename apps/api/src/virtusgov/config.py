"""Configuração da aplicação, lida exclusivamente de variáveis de ambiente."""

from functools import lru_cache
from typing import Literal, Self
from urllib.parse import urlsplit

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

AppEnv = Literal["development", "test", "staging", "production"]
MailBackend = Literal["smtp", "arquivo", "memoria", "desativado"]

# Segredo fixo SOMENTE para development/test; staging/produção exigem SESSION_SECRET próprio.
_DEV_SESSION_SECRET = "virtusgov-dev-somente-local-nunca-em-producao-0000"  # noqa: S105 — bloqueado fora de dev/test pelo validador


class AppSettings(BaseSettings):
    """Configuração comum à API e ao worker (e-mail, links, segredo HMAC, canais de alerta)."""

    # env_ignore_empty: variável vazia (ex.: copiada do .env.example) vale como não definida.
    model_config = SettingsConfigDict(
        env_file=None, extra="ignore", frozen=True, env_ignore_empty=True
    )

    app_env: AppEnv = "development"
    app_base_url: str = "http://localhost:3000"
    app_timezone: str = "America/Sao_Paulo"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    # Sessões, CSRF e chaves HMAC (rate limit, descadastro). Mínimo 32 caracteres fora de dev.
    session_secret: SecretStr = SecretStr(_DEV_SESSION_SECRET)

    # E-mail transacional (convites, recuperação de senha e alertas).
    mail_backend: MailBackend = "desativado"
    mail_from: str = "VirtusGov Intelligence <nao-responda@localhost>"
    mail_file_dir: str | None = None
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: SecretStr | None = None
    smtp_starttls: bool = True

    # WhatsApp via WAHA (opcional; desligado até haver instância e autorização institucional).
    waha_enabled: bool = False
    waha_base_url: str | None = None
    waha_api_key: SecretStr | None = None
    waha_session: str = "default"

    # Arquivos privados (volume montado só na API e no worker; o worker faz o expurgo).
    storage_root: str = "./.dados/documentos"
    # Manutenção (P12/P16/P28): carência entre a exclusão lógica e o expurgo dos arquivos, e
    # remoção de arquivos órfãos (desligada por padrão: só relata; ver runbook de incidentes).
    manutencao_carencia_dias: int = 30
    manutencao_remover_orfaos: bool = False
    # UFs monitoradas nas cargas semanais de dados abertos sem chave (download de emendas da
    # CGU e transferências especiais do Transferegov): siglas ou códigos IBGE separados por
    # vírgula, ex.: "GO". Vazio: os agendamentos semanais não rodam.
    dados_abertos_ufs: str = ""

    @model_validator(mode="after")
    def _exigir_segredos_fora_de_dev(self) -> Self:
        if self.app_env in {"staging", "production"}:
            secret = self.session_secret.get_secret_value()
            if secret == _DEV_SESSION_SECRET or len(secret) < 32:
                raise ValueError("SESSION_SECRET próprio (>= 32 caracteres) é obrigatório")
            if not self.app_base_url.startswith("https://"):
                raise ValueError("APP_BASE_URL deve usar https em staging/produção")
            if self.waha_enabled and not (self.waha_base_url or "").startswith("https://"):
                raise ValueError("WAHA_BASE_URL deve usar https em staging/produção")
        if self.waha_enabled and (not self.waha_base_url or self.waha_api_key is None):
            raise ValueError("WAHA_ENABLED exige WAHA_BASE_URL e WAHA_API_KEY")
        return self

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def allowed_origin(self) -> str:
        parts = urlsplit(self.app_base_url)
        return f"{parts.scheme}://{parts.netloc}"

    @property
    def secret_bytes(self) -> bytes:
        return self.session_secret.get_secret_value().encode("utf-8")


class Settings(AppSettings):
    """Configuração da API (inclui banco do papel runtime, sessões, MFA e uploads)."""

    # URL do papel runtime (sem DDL, sem BYPASSRLS). SecretStr evita vazar senha em repr/logs.
    database_url: SecretStr
    db_pool_size: int = 5
    db_statement_timeout_ms: int = 30_000

    session_idle_seconds: int = 30 * 60
    session_absolute_seconds: int = 12 * 60 * 60

    # Chave AES-256-GCM (base64 URL-safe, 32 bytes) para o segredo TOTP em repouso.
    mfa_encryption_key: SecretStr | None = None

    # Limite de upload (a raiz dos arquivos privados está em AppSettings).
    upload_max_bytes: int = 20 * 1024 * 1024
    # Antivírus (P17): com CLAMAV_HOST a varredura de uploads é obrigatória (falha fechada).
    clamav_host: str | None = None
    clamav_port: int = 3310

    # Assistente IA (etapa 12). Sem provedor: modo extrativo, sem envio a terceiros e sem custo.
    ia_provedor: Literal["nenhum", "anthropic", "openai", "gemini"] = "nenhum"
    ia_modelo: str = "claude-opus-5-5"
    ia_esforco: Literal["low", "medium", "high", "xhigh", "max"] = "high"
    anthropic_api_key: SecretStr | None = None
    # Adaptadores P23 (contratos oficiais verificados em 24/11/2026; sem validação real até haver
    # chave e autorização de custo).
    openai_api_key: SecretStr | None = None
    gemini_api_key: SecretStr | None = None
    ia_max_tokens: int = 16_000
    ia_timeout_segundos: float = 120.0

    @model_validator(mode="after")
    def _exigir_mfa_fora_de_dev(self) -> Self:
        if self.app_env in {"staging", "production"} and self.mfa_encryption_key is None:
            raise ValueError("MFA_ENCRYPTION_KEY é obrigatório em staging/produção")
        chaves = {
            "anthropic": self.anthropic_api_key,
            "openai": self.openai_api_key,
            "gemini": self.gemini_api_key,
        }
        if self.ia_provedor in chaves and chaves[self.ia_provedor] is None:
            raise ValueError(
                f"IA_PROVEDOR={self.ia_provedor} exige {self.ia_provedor.upper()}_API_KEY"
            )
        return self

    @property
    def mfa_required_for_admins(self) -> bool:
        return self.app_env in {"staging", "production"}


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()  # valores vêm do ambiente
