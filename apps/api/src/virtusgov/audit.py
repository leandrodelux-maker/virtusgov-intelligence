"""Registro na trilha de auditoria append-only (audit.events).

Metadados passam por redação; nunca registrar senhas, tokens, CPF ou conteúdo de documentos.
"""

import json
import uuid
from typing import Any

from sqlalchemy import Connection, text

from virtusgov.ids import new_id
from virtusgov.logging import redact


def record(
    conn: Connection,
    action: str,
    *,
    actor: uuid.UUID | None = None,
    organization: uuid.UUID | None = None,
    object_type: str | None = None,
    object_id: str | uuid.UUID | None = None,
    request_id: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    conn.execute(
        text(
            """
            INSERT INTO audit.events
                (id, actor_user_id, organization_id, action, object_type, object_id,
                 request_id, metadata)
            VALUES (:id, :actor, :org, :action, :otype, :oid, :rid, CAST(:meta AS jsonb))
            """
        ),
        {
            "id": new_id(),
            "actor": actor,
            "org": organization,
            "action": action,
            "otype": object_type,
            "oid": str(object_id) if object_id is not None else None,
            "rid": request_id,
            "meta": json.dumps(redact(metadata or {}), default=str),
        },
    )
