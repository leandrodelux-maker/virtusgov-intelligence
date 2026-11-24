"""Indexação de versões de documentos do dossiê (texto por página → trechos com tsvector).

Roda com o papel runtime, na organização do contexto (RLS). Falhas de extração não impedem o
envio do documento: ficam registradas em `workspace.document_indexing` como lacuna.
"""

import json
import uuid
from dataclasses import dataclass

from sqlalchemy import Connection, text

from virtusgov.ia import extracao, seguranca
from virtusgov.storage import StorageProvider


def indexar_versao(
    conn: Connection, *, document_id: uuid.UUID, version: int, data: bytes, mime: str
) -> extracao.Extracao:
    ext = extracao.extrair(data, mime)
    partes = extracao.trechos(ext.paginas) if ext.status == "indexado" else []
    conn.execute(
        text("DELETE FROM workspace.document_passages WHERE document_id = :d AND version = :v"),
        {"d": document_id, "v": version},
    )
    if partes:
        conn.execute(
            text(
                """
            INSERT INTO workspace.document_passages (id, organization_id, document_id, version,
                page, ordinal, content, suspicious)
            SELECT gen_random_uuid(), core.current_org_id(), :d, :v, (x->>'p')::int,
                   (x->>'o')::int, x->>'c', (x->>'s')::boolean
              FROM jsonb_array_elements(CAST(:linhas AS jsonb)) x
            """
            ),
            {
                "d": document_id,
                "v": version,
                "linhas": json.dumps(
                    [
                        {
                            "p": pagina,
                            "o": ordinal,
                            "c": conteudo[:4000],
                            "s": seguranca.suspeita_de_injecao(conteudo),
                        }
                        for pagina, ordinal, conteudo in partes
                    ],
                    ensure_ascii=False,
                ),
            },
        )
    conn.execute(
        text(
            """
        INSERT INTO workspace.document_indexing (organization_id, document_id, version, status,
            pages, passages, detail)
        VALUES (core.current_org_id(), :d, :v, :st, :pg, :n, :det)
        ON CONFLICT (document_id, version) DO UPDATE SET status = EXCLUDED.status,
            pages = EXCLUDED.pages, passages = EXCLUDED.passages, detail = EXCLUDED.detail,
            indexed_at = now()
        """
        ),
        {
            "d": document_id,
            "v": version,
            "st": ext.status,
            "pg": ext.total_paginas,
            "n": len(partes),
            "det": ext.detalhe,
        },
    )
    return ext


@dataclass
class ResultadoReindexacao:
    versoes: int = 0
    indexadas: int = 0
    sem_texto: int = 0
    nao_suportadas: int = 0
    falhas: int = 0


def indexar_pendentes(
    conn: Connection, storage: StorageProvider, organization_id: uuid.UUID, limite: int = 200
) -> ResultadoReindexacao:
    """Indexa versões atuais ainda sem registro de indexação (ex.: enviadas antes da etapa 12)."""
    pendentes = conn.execute(
        text(
            """
        SELECT v.document_id, v.version, v.storage_key, v.mime_type
          FROM workspace.document_versions v
          JOIN workspace.documents d ON d.id = v.document_id
         WHERE d.deleted_at IS NULL AND v.version = d.current_version
           AND NOT EXISTS (SELECT 1 FROM workspace.document_indexing i
                            WHERE i.document_id = v.document_id AND i.version = v.version)
         ORDER BY v.uploaded_at LIMIT :lim
        """
        ),
        {"lim": limite},
    ).all()
    res = ResultadoReindexacao()
    for p in pendentes:
        res.versoes += 1
        try:
            data = storage.read(organization_id, p.storage_key)
        except OSError:
            res.falhas += 1
            continue
        ext = indexar_versao(
            conn, document_id=p.document_id, version=p.version, data=data, mime=p.mime_type
        )
        match ext.status:
            case "indexado":
                res.indexadas += 1
            case "sem_texto":
                res.sem_texto += 1
            case "nao_suportado":
                res.nao_suportadas += 1
            case _:
                res.falhas += 1
    return res
