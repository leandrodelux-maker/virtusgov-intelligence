"""Criação do engine SQLAlchemy (psycopg 3) com pool pequeno e timeouts."""

from sqlalchemy import Engine, create_engine


def make_engine(url: str, *, pool_size: int = 5, statement_timeout_ms: int = 30_000) -> Engine:
    if not url.startswith("postgresql+psycopg://"):
        raise ValueError("DATABASE_URL deve usar o driver postgresql+psycopg://")
    return create_engine(
        url,
        pool_size=pool_size,
        max_overflow=0,
        pool_pre_ping=True,
        pool_recycle=1800,
        pool_timeout=10,
        connect_args={
            "application_name": "virtusgov",
            "connect_timeout": 5,
            "options": f"-c statement_timeout={statement_timeout_ms} -c timezone=UTC",
        },
    )
