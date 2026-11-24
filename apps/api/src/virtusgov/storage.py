"""Armazenamento privado de arquivos (volume montado só no backend).

Caminho físico = <raiz>/<organization_id>/<chave aleatória de 256 bits em hex>. O nome enviado
pelo usuário nunca compõe o caminho. Interface pronta para um provedor S3 futuro.
"""

import os
import re
import secrets
import shutil
import uuid
from collections.abc import Iterator
from contextlib import AbstractContextManager, contextmanager
from pathlib import Path
from typing import BinaryIO, Protocol

_KEY_RE = re.compile(r"^[0-9a-f]{64}$")
_TMP_RE = re.compile(r"^[0-9a-f]{64}\.tmp$")


class StorageProvider(Protocol):
    def save(self, organization_id: uuid.UUID, data: bytes) -> str: ...

    def read(self, organization_id: uuid.UUID, key: str) -> bytes: ...

    def delete(self, organization_id: uuid.UUID, key: str) -> None: ...

    def path(self, organization_id: uuid.UUID, key: str) -> Path: ...

    def new_file(
        self, organization_id: uuid.UUID
    ) -> AbstractContextManager[tuple[str, BinaryIO]]: ...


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
        """Remove um arquivo (órfão, expurgado ou exportação vencida). Idempotente."""
        self._path(organization_id, key).unlink(missing_ok=True)

    def path(self, organization_id: uuid.UUID, key: str) -> Path:
        """Caminho físico (para envio em fluxo de arquivos grandes, como exportações)."""
        return self._path(organization_id, key)

    @contextmanager
    def new_file(self, organization_id: uuid.UUID) -> Iterator[tuple[str, BinaryIO]]:
        """Grava em fluxo em `<chave>.tmp` e só promove a `<chave>` se tudo der certo."""
        key = secrets.token_hex(32)
        path = self._path(organization_id, key)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        fh = tmp.open("xb")
        try:
            yield key, fh
            fh.flush()
            os.fsync(fh.fileno())
            fh.close()
            tmp.replace(path)
        except BaseException:
            fh.close()
            tmp.unlink(missing_ok=True)
            raise

    def organizations(self) -> list[uuid.UUID]:
        """Diretórios de organização existentes (nomes que não são UUID são ignorados)."""
        if not self.root.is_dir():
            return []
        encontrados = []
        for item in self.root.iterdir():
            try:
                encontrados.append(uuid.UUID(item.name))
            except ValueError:
                continue
        return encontrados

    def files(self, organization_id: uuid.UUID) -> list[tuple[str, float]]:
        """(nome, mtime) dos arquivos de uma organização: chaves e temporários `.tmp`."""
        pasta = self.root / str(uuid.UUID(str(organization_id)))
        if not pasta.is_dir():
            return []
        return [
            (f.name, f.stat().st_mtime)
            for f in pasta.iterdir()
            if f.is_file() and (_KEY_RE.match(f.name) or _TMP_RE.match(f.name))
        ]

    def delete_temporary(self, organization_id: uuid.UUID, name: str) -> None:
        if not _TMP_RE.match(name):
            raise ValueError("nome de temporário inválido")
        (self.root / str(uuid.UUID(str(organization_id))) / name).unlink(missing_ok=True)

    def delete_organization(self, organization_id: uuid.UUID) -> None:
        """Expurgo da organização encerrada: remove o diretório inteiro (idempotente)."""
        pasta = (self.root / str(uuid.UUID(str(organization_id)))).resolve()
        if self.root not in pasta.parents:
            raise ValueError("caminho fora da raiz de armazenamento")
        if pasta.exists():
            shutil.rmtree(pasta)
