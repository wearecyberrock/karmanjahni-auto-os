"""Database engine and session management (SQLite locally, PostgreSQL in production)."""

from collections.abc import Generator
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from app.config import get_settings


class Base(DeclarativeBase):
    pass


def _make_engine(url: str):
    connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
    engine = create_engine(url, connect_args=connect_args, future=True)
    if url.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    return engine


settings = get_settings()
engine = _make_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _auto_migrate_sqlite(bind_engine) -> None:
    if not str(bind_engine.url).startswith("sqlite"):
        return
    insp = inspect(bind_engine)
    migrations = [
        ("vehicles", "show_on_website", "BOOLEAN NOT NULL DEFAULT 1"),
        ("customer_inquiries", "source_channel", "VARCHAR(32) NOT NULL DEFAULT 'local'"),
        ("customer_inquiries", "external_ref", "VARCHAR(80)"),
        ("customer_inquiries", "vehicle_label", "VARCHAR(140)"),
        ("customer_inquiries", "staff_notes", "TEXT"),
    ]
    with bind_engine.begin() as conn:
        for table_name, col_name, col_ddl in migrations:
            if not insp.has_table(table_name):
                continue
            existing_cols = {c["name"] for c in insp.get_columns(table_name)}
            if col_name not in existing_cols:
                conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_ddl}"))


def init_db(target_engine=None) -> None:
    import app.models  # noqa: F401
    bind_engine = target_engine or engine
    Base.metadata.create_all(bind=bind_engine)
    _auto_migrate_sqlite(bind_engine)
