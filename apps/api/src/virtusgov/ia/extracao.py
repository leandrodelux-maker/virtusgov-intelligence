"""Extração de texto por página (PDF via pypdf; TXT/CSV) e divisão em trechos citáveis.

Sem OCR: PDF digitalizado (imagem) resulta em `sem_texto`, exibido como lacuna. Formatos sem
extração (DOCX, XLSX, ODT, imagens) resultam em `nao_suportado`. Nada é inventado.
"""

import io
import re
from dataclasses import dataclass, field
from typing import Literal

from pypdf import PdfReader

StatusExtracao = Literal["indexado", "sem_texto", "nao_suportado", "falhou"]
MAX_PAGINAS = 500
MAX_CARACTERES = 2_000_000
TAMANHO_TRECHO = 1200


@dataclass(frozen=True)
class Extracao:
    status: StatusExtracao
    paginas: list[tuple[int | None, str]] = field(default_factory=list)
    total_paginas: int | None = None
    detalhe: str | None = None


def _decodificar(data: bytes) -> str:
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def extrair(data: bytes, mime: str) -> Extracao:
    if mime in ("text/plain", "text/csv"):
        texto = _decodificar(data)[:MAX_CARACTERES]
        if not texto.strip():
            return Extracao("sem_texto", detalhe="arquivo de texto vazio")
        return Extracao("indexado", [(None, texto)], None)
    if mime != "application/pdf":
        return Extracao("nao_suportado", detalhe=f"formato {mime} sem extração de texto")
    try:
        leitor = PdfReader(io.BytesIO(data))
        if leitor.is_encrypted:
            return Extracao("nao_suportado", detalhe="PDF protegido por senha")
        total = len(leitor.pages)
        paginas: list[tuple[int | None, str]] = []
        usados = 0
        for numero, pagina in enumerate(leitor.pages, start=1):
            if numero > MAX_PAGINAS or usados >= MAX_CARACTERES:
                break
            texto = (pagina.extract_text() or "")[: MAX_CARACTERES - usados]
            usados += len(texto)
            paginas.append((numero, texto))
    except Exception as exc:  # noqa: BLE001 — PDF malformado não pode derrubar o envio
        return Extracao("falhou", detalhe=f"falha ao ler PDF ({type(exc).__name__})")
    if not any(t.strip() for _, t in paginas):
        return Extracao(
            "sem_texto",
            total_paginas=total,
            detalhe="PDF sem texto extraível (provavelmente digitalizado; OCR indisponível)",
        )
    detalhe = f"somente as {len(paginas)} primeiras páginas" if len(paginas) < total else None
    return Extracao("indexado", paginas, total, detalhe)


def trechos(
    paginas: list[tuple[int | None, str]], tamanho: int = TAMANHO_TRECHO
) -> list[tuple[int | None, int, str]]:
    """(página, ordinal, conteúdo): parágrafos agrupados até ~`tamanho` caracteres."""
    saida: list[tuple[int | None, int, str]] = []
    ordinal = 0
    for pagina, texto in paginas:
        blocos = [
            re.sub(r"[ \t]+", " ", b).strip() for b in re.split(r"\n\s*\n|\r\n\s*\r\n", texto)
        ]
        atual = ""
        for bloco in (b for b in blocos if b):
            while len(bloco) > tamanho:  # parágrafo enorme: corta em limites de palavra
                corte = bloco.rfind(" ", 0, tamanho)
                corte = corte if corte > tamanho // 2 else tamanho
                if atual:
                    ordinal += 1
                    saida.append((pagina, ordinal, atual))
                    atual = ""
                ordinal += 1
                saida.append((pagina, ordinal, bloco[:corte].strip()))
                bloco = bloco[corte:].strip()
            if atual and len(atual) + len(bloco) + 1 > tamanho:
                ordinal += 1
                saida.append((pagina, ordinal, atual))
                atual = ""
            atual = f"{atual}\n{bloco}" if atual else bloco
        if atual:
            ordinal += 1
            saida.append((pagina, ordinal, atual))
    return saida
