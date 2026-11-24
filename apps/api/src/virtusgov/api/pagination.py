"""Paginação por cursor (keyset) opaco: base64url de JSON [instante ISO, id]."""

import base64
import binascii
import json
import uuid
from datetime import datetime

from virtusgov.api.errors import ApiError

MAX_LIMIT = 200


def encode_cursor(moment: datetime, row_id: uuid.UUID) -> str:
    raw = json.dumps([moment.isoformat(), str(row_id)]).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str | None) -> tuple[datetime, uuid.UUID] | None:
    if not cursor:
        return None
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4))
        moment, row_id = json.loads(raw)
        return datetime.fromisoformat(moment), uuid.UUID(row_id)
    except (binascii.Error, ValueError, TypeError) as exc:
        raise ApiError(422, "Cursor de paginação inválido.", code="cursor_invalido") from exc
