from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

import os

SQLALCHEMY_DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./app.db")

# Если SQLite и указана папка, создаем директорию при необходимости
if SQLALCHEMY_DATABASE_URL.startswith("sqlite:////"):
    db_path = SQLALCHEMY_DATABASE_URL.replace("sqlite:////", "/")
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
elif SQLALCHEMY_DATABASE_URL.startswith("sqlite:///./"):
    os.makedirs(".", exist_ok=True)

engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False} if SQLALCHEMY_DATABASE_URL.startswith("sqlite") else {}
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
