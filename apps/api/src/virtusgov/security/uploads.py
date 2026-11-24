"""Validação de uploads: tipo detectado pelo CONTEÚDO (assinatura), extensão coerente,
proteção contra zip bomb e sanitização do nome original (nunca usado como caminho)."""

import io
import re
import unicodedata
import zipfile
from pathlib import PurePosixPath, PureWindowsPath

PDF = "application/pdf"
PNG = "image/png"
JPEG = "image/jpeg"
CSV = "text/csv"
TXT = "text/plain"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
ODT = "application/vnd.oasis.opendocument.text"

EXTENSOES: dict[str, set[str]] = {
    PDF: {".pdf"},
    PNG: {".png"},
    JPEG: {".jpg", ".jpeg"},
    CSV: {".csv"},
    TXT: {".txt"},
    DOCX: {".docx"},
    XLSX: {".xlsx"},
    ODT: {".odt"},
}
ZIP_MAX_DESCOMPACTADO = 100 * 1024 * 1024
ZIP_MAX_ENTRADAS = 2000


class UploadRecusado(ValueError):
    """Arquivo não permitido; mensagem exibível (PT-BR)."""


def _extensao(nome: str) -> str:
    return PurePosixPath(nome.lower()).suffix


def _tipo_zip(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            infos = z.infolist()
            if len(infos) > ZIP_MAX_ENTRADAS:
                raise UploadRecusado("Arquivo compactado com entradas em excesso.")
            if sum(i.file_size for i in infos) > ZIP_MAX_DESCOMPACTADO:
                raise UploadRecusado("Arquivo muito grande quando descompactado.")
            nomes = {i.filename for i in infos}
            if "word/document.xml" in nomes and "[Content_Types].xml" in nomes:
                return DOCX
            if "xl/workbook.xml" in nomes and "[Content_Types].xml" in nomes:
                return XLSX
            if "mimetype" in nomes and z.read("mimetype").strip() == ODT.encode():
                return ODT
    except zipfile.BadZipFile as exc:
        raise UploadRecusado("Arquivo compactado inválido.") from exc
    raise UploadRecusado("Tipo de arquivo não permitido.")


def sniff(data: bytes, nome: str) -> str:
    """Retorna o tipo MIME permitido detectado ou levanta UploadRecusado."""
    if not data:
        raise UploadRecusado("Arquivo vazio.")
    if data.startswith(b"%PDF-"):
        tipo = PDF
    elif data.startswith(b"\x89PNG\r\n\x1a\n"):
        tipo = PNG
    elif data.startswith(b"\xff\xd8\xff"):
        tipo = JPEG
    elif data.startswith(b"PK\x03\x04"):
        tipo = _tipo_zip(data)
    elif _extensao(nome) in {".csv", ".txt"}:
        if b"\x00" in data:
            raise UploadRecusado("Arquivo de texto com conteúdo binário.")
        try:
            data.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise UploadRecusado("Arquivo de texto deve estar em UTF-8.") from exc
        tipo = CSV if _extensao(nome) == ".csv" else TXT
    else:
        raise UploadRecusado(
            "Tipo de arquivo não permitido. Envie PDF, imagem (PNG/JPEG), DOCX, XLSX, ODT, "
            "CSV ou TXT."
        )
    if _extensao(nome) not in EXTENSOES[tipo]:
        raise UploadRecusado("A extensão do arquivo não corresponde ao seu conteúdo.")
    return tipo


def sanitize_filename(nome: str) -> str:
    """Nome exibível: só o último componente, sem controle/separadores, até 200 caracteres."""
    base = PureWindowsPath(PurePosixPath(nome.replace("\x00", "")).name).name
    base = unicodedata.normalize("NFC", base)
    base = "".join(ch for ch in base if ch.isprintable())
    base = re.sub(r'[\\/:*?"<>|]', "_", base).strip().strip(".")
    if not base:
        return "arquivo"
    if len(base) > 200:
        stem, _, ext = base.rpartition(".") if "." in base else (base, "", "")
        ext = f".{ext}" if ext and len(ext) <= 10 else ""
        base = stem[: 200 - len(ext)] + ext
    return base
