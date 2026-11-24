import io
import uuid
import zipfile
from pathlib import Path

import pytest

from virtusgov.security import uploads
from virtusgov.storage import LocalStorage

PDF = b"%PDF-1.7\n%\xe2\xe3\xcf\xd3\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


def _zip(entries: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, data in entries.items():
            z.writestr(name, data)
    return buf.getvalue()


def test_tipos_permitidos_detectados_pelo_conteudo() -> None:
    assert uploads.sniff(PDF, "plano.pdf") == "application/pdf"
    assert uploads.sniff(PNG, "foto.png") == "image/png"
    assert uploads.sniff(b"\xff\xd8\xff\xe0" + b"0" * 20, "foto.jpeg") == "image/jpeg"
    docx = _zip({"[Content_Types].xml": b"<x/>", "word/document.xml": b"<w/>"})
    assert uploads.sniff(docx, "parecer.docx").endswith("wordprocessingml.document")
    xlsx = _zip({"[Content_Types].xml": b"<x/>", "xl/workbook.xml": b"<w/>"})
    assert uploads.sniff(xlsx, "extrato.xlsx").endswith("spreadsheetml.sheet")
    assert uploads.sniff(b"data;valor\n04/12/2025;227282,00\n", "extrato.csv") == "text/csv"


@pytest.mark.parametrize(
    ("conteudo", "nome"),
    [
        (b"MZ\x90\x00executavel", "plano.pdf"),  # executável disfarçado
        (PDF, "plano.exe"),  # extensão proibida
        (PNG, "plano.pdf"),  # extensão não confere com o conteúdo
        (b"<script>alert(1)</script>", "pagina.html"),
        (b"texto\x00binario", "dados.csv"),
        (_zip({"x.txt": b"1"}), "planilha.xlsx"),  # zip comum não é xlsx
    ],
)
def test_arquivos_invalidos_sao_recusados(conteudo: bytes, nome: str) -> None:
    with pytest.raises(uploads.UploadRecusado):
        uploads.sniff(conteudo, nome)


def test_zip_bomb_e_recusado() -> None:
    bomba = io.BytesIO()
    with zipfile.ZipFile(bomba, "w", compression=zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", b"<x/>")
        z.writestr("word/document.xml", b"0" * (120 * 1024 * 1024))
    with pytest.raises(uploads.UploadRecusado, match="descompactado"):
        uploads.sniff(bomba.getvalue(), "bomba.docx")


@pytest.mark.parametrize(
    ("bruto", "esperado"),
    [
        ("../../etc/passwd", "passwd"),
        ("..\\..\\windows\\system32\\cmd.pdf", "cmd.pdf"),
        ("plano\x00.pdf", "plano.pdf"),
        ("  ", "arquivo"),
        ("a" * 300 + ".pdf", "a" * 196 + ".pdf"),
    ],
)
def test_nome_original_sanitizado(bruto: str, esperado: str) -> None:
    assert uploads.sanitize_filename(bruto) == esperado


def test_armazenamento_usa_chave_aleatoria_e_nao_sai_da_raiz(tmp_path: Path) -> None:
    storage = LocalStorage(tmp_path)
    org = uuid.uuid4()
    key = storage.save(org, PDF)
    assert len(key) == 64 and all(c in "0123456789abcdef" for c in key)
    assert storage.read(org, key) == PDF
    assert (tmp_path / str(org) / key).exists()
    for ruim in ("../../segredo", "a" * 63, key.upper()):
        with pytest.raises(ValueError):
            storage.read(org, ruim)
    with pytest.raises(FileNotFoundError):
        storage.read(uuid.uuid4(), key), "outra organização não acessa o arquivo"
