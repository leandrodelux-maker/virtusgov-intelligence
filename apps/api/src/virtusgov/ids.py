"""Identificadores internos: UUID v7 (ordenável por tempo), gerados na aplicação."""

import uuid


def new_id() -> uuid.UUID:
    return uuid.uuid7()
