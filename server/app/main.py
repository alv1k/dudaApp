from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.database import engine, Base
from app.routers import inbox, tasks, pantry, shopping, recipes

from sqlalchemy import text, inspect

# Автоматически создаем таблицы в SQLite при старте
Base.metadata.create_all(bind=engine)

# Автоматическая миграция новых колонок для существующих таблиц
try:
    with engine.connect() as conn:
        inspector = inspect(engine)
        if "recipes" in inspector.get_table_names():
            columns = [c["name"] for c in inspector.get_columns("recipes")]
            if "category" not in columns:
                conn.execute(text("ALTER TABLE recipes ADD COLUMN category VARCHAR DEFAULT 'main'"))
            if "is_favorite" not in columns:
                conn.execute(text("ALTER TABLE recipes ADD COLUMN is_favorite BOOLEAN DEFAULT 0"))
            conn.commit()
except Exception as e:
    print(f"Migration error (ignored if columns exist): {e}")

app = FastAPI(
    title="Life & Pantry Manager API",
    description="Бэкенд для задач, буфера входящих, кладовой, рецептов и списка покупок с поддержкой виджетов",
    version="1.0.0",
)

# Разрешаем запросы от мобильного приложения (React Native) и локальных клиентов
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(inbox.router, prefix="/api")
app.include_router(tasks.router, prefix="/api")
app.include_router(pantry.router, prefix="/api")
app.include_router(shopping.router, prefix="/api")
app.include_router(recipes.router, prefix="/api")

import os
from fastapi import HTTPException
from fastapi.responses import FileResponse

@app.get("/")
def root():
    return {
        "status": "online",
        "service": "Life & Pantry Manager API",
        "docs": "/docs",
        "download_apk": "/download/app.apk"
    }

@app.get("/download/app.apk")
def download_apk():
    # Ищем APK файл в папке /app/data/LifePantry.apk или локальной data/LifePantry.apk
    candidates = [
        os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "LifePantry.apk"),
        "/app/data/LifePantry.apk",
        os.path.join(os.getcwd(), "data", "LifePantry.apk")
    ]
    for apk_path in candidates:
        if os.path.exists(apk_path):
            return FileResponse(
                path=apk_path,
                filename="LifePantry.apk",
                media_type="application/vnd.android.package-archive"
            )
    raise HTTPException(status_code=404, detail="Файл APK еще не загружен на сервер")

