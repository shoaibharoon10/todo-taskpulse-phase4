import os
from sqlmodel import create_engine, SQLModel, Session, text
from dotenv import load_dotenv

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL environment variable is not set")

engine = create_engine(DATABASE_URL, echo=True)


def create_db_and_tables():
    # Create tables that do not exist yet (idempotent).
    SQLModel.metadata.create_all(engine)

    # ── Schema migrations ────────────────────────────────────────────────────
    # ADD COLUMN IF NOT EXISTS is idempotent — safe to run on every startup.
    # Existing rows receive the DEFAULT value; fresh tables already have the
    # column from create_all above.
    with Session(engine) as session:
        session.exec(
            text(
                "ALTER TABLE todo "
                "ADD COLUMN IF NOT EXISTS priority VARCHAR DEFAULT 'medium'"
            )
        )
        session.commit()
