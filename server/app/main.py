from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.database import engine, Base
from app.routers import inbox, tasks, pantry, shopping, recipes

# Автоматически создаем таблицы в SQLite при старте
Base.metadata.create_all(bind=engine)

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

@app.get("/")
def root():
    return {
        "status": "online",
        "service": "Life & Pantry Manager API",
        "docs": "/docs",
    }
