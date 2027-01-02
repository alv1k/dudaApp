import os

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from app.database import SQLALCHEMY_DATABASE_URL, engine

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASELINE_REVISION = "0001_baseline"


def build_config() -> Config:
    cfg = Config(os.path.join(BASE_DIR, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(BASE_DIR, "alembic"))
    cfg.set_main_option("sqlalchemy.url", SQLALCHEMY_DATABASE_URL.replace("%", "%%"))
    return cfg


def main() -> None:
    cfg = build_config()
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    # Существующая БД без alembic_version: фиксируем baseline и накатываем новые миграции
    if "users" in tables and "alembic_version" not in tables:
        command.stamp(cfg, BASELINE_REVISION)
    command.upgrade(cfg, "head")


if __name__ == "__main__":
    main()
