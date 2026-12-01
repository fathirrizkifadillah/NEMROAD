"""SQLAlchemy 2.0 database engine and session dependency."""

from __future__ import annotations

from collections.abc import Generator
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    """Base declarative class for all ORM entities."""


def create_db_engine(database_url: str) -> Engine:
    """Create SQLAlchemy engine supporting both SQLite and PostgreSQL cleanly."""
    is_sqlite = database_url.startswith("sqlite")
    if is_sqlite and database_url.startswith("sqlite:///"):
        raw_path = database_url.removeprefix("sqlite:///")
        if raw_path and raw_path != ":memory:":
            Path(raw_path).resolve().parent.mkdir(parents=True, exist_ok=True)
        return create_engine(
            database_url,
            connect_args={"check_same_thread": False},
            future=True,
        )

    return create_engine(
        database_url,
        pool_pre_ping=True,
        future=True,
    )


def build_session_factory(engine: Engine) -> sessionmaker[Session]:
    """Return configured SQLAlchemy session factory."""
    return sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def db_session_dependency(session_factory: sessionmaker[Session]) -> Generator[Session, None, None]:
    """Yield one database session per request and always close it cleanly."""
    db = session_factory()
    try:
        yield db
    finally:
        db.close()
