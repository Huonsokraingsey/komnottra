"""Bring the database schema up to date. Run before starting the API:

    python -m app.migrate

- Fresh database: runs every migration from scratch.
- Database created by the old `Base.metadata.create_all` (tables exist but no
  `alembic_version` table): marks it as being at the baseline revision first,
  so the baseline doesn't try to re-create existing tables. Then applies any
  newer migrations.
- Already-managed database: applies only migrations it hasn't seen yet.
"""
import logging
import os

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from app.database import engine

BASELINE_REVISION = "0001"

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("komnottra.migrate")
logger.setLevel(logging.INFO)  # alembic.ini sets the root logger to WARNING


def main() -> None:
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    cfg = Config(os.path.join(backend_dir, "alembic.ini"))

    tables = set(inspect(engine).get_table_names())
    if "alembic_version" not in tables and "users" in tables:
        logger.info("Existing pre-Alembic schema detected; stamping baseline %s", BASELINE_REVISION)
        command.stamp(cfg, BASELINE_REVISION)

    command.upgrade(cfg, "head")
    logger.info("Database schema is up to date.")


if __name__ == "__main__":
    main()
