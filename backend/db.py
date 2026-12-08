"""SQLAlchemy engine, session factory, and SQLite pragmas for Umai.AI.

SQLite database lives at backend/data/umai.db. WAL journal mode allows
concurrent readers while a writer is active; busy_timeout avoids immediate
"database is locked" errors under the FastAPI threadpool (sync routes run in
real OS threads, so multiple connections can race on write).
"""
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import sessionmaker, DeclarativeBase

from config import get_settings

DB_PATH = get_settings().data_dir / "umai.db"
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

engine = create_engine(
    f"sqlite:///{DB_PATH}",
    connect_args={"check_same_thread": False},  # FastAPI threadpool uses multiple threads
    pool_pre_ping=True,
)


@event.listens_for(engine, "connect")
def _set_sqlite_pragma(dbapi_conn, _):
    cur = dbapi_conn.cursor()
    cur.execute("PRAGMA journal_mode=WAL;")
    cur.execute("PRAGMA foreign_keys=ON;")
    cur.execute("PRAGMA busy_timeout=5000;")
    cur.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    """FastAPI dependency yielding a request-scoped session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def migrate_launch_columns(target_engine):
    """Add provenance/session versions without deleting existing SQLite data.

    Old reading rows remain 'legacy': their assessment source is unknown.
    Run on startup before accepting requests; safe to run again.
    """
    additions = {
        "users": {
            "child_session_version": "INTEGER NOT NULL DEFAULT 0",
            "parent_session_version": "INTEGER NOT NULL DEFAULT 0",
            "consent_at": "DATETIME",
        },
        "reading_sessions": {
            "assessment_source": "VARCHAR(16) NOT NULL DEFAULT 'legacy'",
            "language": "VARCHAR(8) NOT NULL DEFAULT 'unknown'",
            "text_level": "VARCHAR(16) NOT NULL DEFAULT 'unknown'",
            "client_id": "VARCHAR(36)",
        },
    }
    with target_engine.begin() as connection:
        inspector = inspect(connection)
        for table, columns in additions.items():
            if not inspector.has_table(table):
                continue
            existing = {column["name"] for column in inspector.get_columns(table)}
            for name, definition in columns.items():
                if name not in existing:
                    connection.execute(text(f'ALTER TABLE "{table}" ADD COLUMN "{name}" {definition}'))
        if inspector.has_table("reading_sessions"):
            connection.execute(text(
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_reading_delivery ON reading_sessions (user_id, client_id)"
            ))


def init_db():
    """Create all tables that don't exist yet. Call once at app startup."""
    import models  # noqa: F401  (register mappings)

    Base.metadata.create_all(bind=engine)
    migrate_launch_columns(engine)
