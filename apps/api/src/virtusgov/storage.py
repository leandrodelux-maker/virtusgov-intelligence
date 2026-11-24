"""Armazenamento privado de arquivos (volume montado só no backend).

Caminho físico = <raiz>/<organization_id>/<chave aleatória de 256 bits em hex>. O nome enviado
pelo usuário nunca compõe o caminho. Interface pronta para um provedor S3 futuro.
"""

import os
import re
import secrets
import uuid
from pathlib import Path
from typing import Protocol

_KEY_RE = re.compile(r"^[0-9a-f]{64}$")


class StorageProvider(Protocol):
    def save(self, organization_id: uuid.UUID, data: bytes) -> str: ...

    def read(self, organization_id: uuid.UUID, key: str) -> bytes: ...

    def delete(self, organization_id: uuid.UUID, key: str) -> None: ...


class LocalStorage:
    def __init__(self, root: Path | str) -> None:
        self.root = Path(root).resolve()

    def _path(self, organization_id: uuid.UUID, key: str) -> Path:
        if not _KEY_RE.match(key):
            raise ValueError("chave de armazenamento inválida")
        path = (self.root / str(uuid.UUID(str(organization_id))) / key).resolve()
        if self.root not in path.parents:
            raise ValueError("caminho fora da raiz de armazenamento")
        return path

    def save(self, organization_id: uuid.UUID, data: bytes) -> str:
        key = secrets.token_hex(32)
        path = self._path(organization_id, key)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        with tmp.open("xb") as fh:  # "x": nunca sobrescreve
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        tmp.replace(path)
        return key

    def read(self, organization_id: uuid.UUID, key: str) -> bytes:
        return self._path(organization_id, key).read_bytes()

    def delete(self, organization_id: uuid.UUID, key: str) -> None:
        """Remove arquivo cuja gravação no banco não se confirmou (evita órfãos)."""
        self._path(organization_id, key).unlink(missing_ok=True)
