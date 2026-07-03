"""SQLAlchemy engine, session factory, and SQLite pragmas for Umai.AI.

SQLite database lives at backend/data/umai.db. WAL journal mode allows
concurrent readers while a writer is active; busy_timeout avoids immediate
"database is locked" errors under the FastAPI threadpool (sync routes run in
real OS threads, so multiple connections can race on write).
"""
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, DeclarativeBase

from config import BASE_DIR

DB_PATH = BASE_DIR / "data" / "umai.db"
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


def init_db():
    """Create all tables that don't exist yet. Call once at app startup."""
    import models  # noqa: F401  (register mappings)

    Base.metadata.create_all(bind=engine)
