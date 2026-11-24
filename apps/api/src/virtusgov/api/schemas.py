"""Modelos de entrada/saída compartilhados (campos em PT-BR, snake_case)."""

import re
import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

Papel = Literal["admin_org", "gestor", "analista", "controle_interno", "leitor"]
TipoOrganizacao = Literal["prefeitura", "fundo", "secretaria", "camara", "consorcio", "outro"]

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def normalize_email(value: str) -> str:
    email = value.strip().lower()
    if not (3 <= len(email) <= 254) or not _EMAIL_RE.match(email):
        raise ValueError("e-mail inválido")
    return email


Email = Annotated[str, Field(max_length=254), AfterValidator(normalize_email)]
SenhaEntrada = Annotated[str, Field(min_length=1, max_length=128)]


class Entrada(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


class UsuarioOut(BaseModel):
    id: uuid.UUID
    nome: str
    email: str
    admin_plataforma: bool
    mfa_ativo: bool


class OrganizacaoResumo(BaseModel):
    id: uuid.UUID
    nome: str
    slug: str = Field(description="Endereço do portal público: /portal/{slug}")
    tipo: str
    papel: str


class SessaoOut(BaseModel):
    usuario: UsuarioOut
    csrf_token: str
    mfa_pendente: bool
    mfa_obrigatorio: bool
    organizacoes: list[OrganizacaoResumo]
    organizacao_ativa: uuid.UUID | None
    papel: str | None
    permissoes: list[str]
    expira_em: datetime | None = None


class Mensagem(BaseModel):
    mensagem: str
