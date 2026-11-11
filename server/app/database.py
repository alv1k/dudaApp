from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
default_db_path = os.path.join(BASE_DIR, "app.db").replace(os.sep, "/")
default_db_url = f"sqlite:///{default_db_path}"

SQLALCHEMY_DATABASE_URL = os.getenv("DATABASE_URL", default_db_url)

# Если SQLite и указана папка, создаем директорию при необходимости
if SQLALCHEMY_DATABASE_URL.startswith("sqlite:////"):
    db_path = SQLALCHEMY_DATABASE_URL.replace("sqlite:////", "/")
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
elif SQLALCHEMY_DATABASE_URL.startswith("sqlite:///./"):
    os.makedirs(".", exist_ok=True)

from sqlalchemy import event

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False, "timeout": 15} if SQLALCHEMY_DATABASE_URL.startswith("sqlite") else {}
)

# Включаем WAL-режим (Write-Ahead Logging) для SQLite:
# 1. Параллельное чтение без блокировок пишущими транзакциями
# 2. Мгновенная запись (sub-millisecond)
# 3. Защита от ошибки "database is locked" через busy_timeout
if SQLALCHEMY_DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.execute("PRAGMA busy_timeout=5000")
        cursor.execute("PRAGMA cache_size=-64000")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
