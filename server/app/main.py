import json
import logging
import os
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from app.database import engine, Base
from app.routers import inbox, tasks, pantry, shopping, recipes, auth
from app.security_logging import install_token_redaction

from sqlalchemy import text, inspect

install_token_redaction()
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper(), format="%(asctime)s %(levelname)s %(name)s %(message)s")
access_logger = logging.getLogger("duda.access")

ENV_NAME = os.getenv("ENV", "development").lower()
IS_PRODUCTION = ENV_NAME in ("prod", "production")
ENABLE_DOCS = os.getenv("ENABLE_DOCS", "0" if IS_PRODUCTION else "1").lower() in ("1", "true", "yes")


def _allowed_origins():
    raw = os.getenv("ALLOWED_ORIGINS", "")
    origins = [o.strip() for o in raw.split(",") if o.strip()]
    if origins:
        return origins
    if IS_PRODUCTION:
        return ["https://duda-tasks.tiinservice.online"]
    return ["*"]

# Автоматически создаем таблицы в SQLite при старте
Base.metadata.create_all(bind=engine)

# Автоматическая миграция новых колонок для существующих таблиц
try:
    with engine.connect() as conn:
        inspector = inspect(engine)
        tables = inspector.get_table_names()

        # Миграция колонок в recipes
        if "recipes" in tables:
            columns = [c["name"] for c in inspector.get_columns("recipes")]
            if "category" not in columns:
                conn.execute(text("ALTER TABLE recipes ADD COLUMN category VARCHAR DEFAULT 'main'"))
            if "is_favorite" not in columns:
                conn.execute(text("ALTER TABLE recipes ADD COLUMN is_favorite BOOLEAN DEFAULT 0"))
            if "user_id" not in columns:
                conn.execute(text("ALTER TABLE recipes ADD COLUMN user_id INTEGER REFERENCES users(id)"))

        # Миграция колонок в tasks
        if "tasks" in tables:
            columns = [c["name"] for c in inspector.get_columns("tasks")]
            if "removed" not in columns:
                conn.execute(text("ALTER TABLE tasks ADD COLUMN removed BOOLEAN DEFAULT 0"))
            if "done" not in columns:
                conn.execute(text("ALTER TABLE tasks ADD COLUMN done BOOLEAN DEFAULT 0"))
                conn.execute(text("UPDATE tasks SET done = is_completed WHERE is_completed IS NOT NULL"))
            if "completion_candidate" not in columns:
                conn.execute(text("ALTER TABLE tasks ADD COLUMN completion_candidate BOOLEAN DEFAULT 0"))

        # Миграция user_id для других таблиц
        for tbl in ["inbox_items", "tasks", "pantry_items", "shopping_items"]:
            if tbl in tables:
                columns = [c["name"] for c in inspector.get_columns(tbl)]
                if "user_id" not in columns:
                    conn.execute(text(f"ALTER TABLE {tbl} ADD COLUMN user_id INTEGER REFERENCES users(id)"))

        conn.commit()

        # Автоматическая дедупликация продуктов в кладовой
        try:
            if "pantry_items" in tables:
                p_rows = conn.execute(text("SELECT id, user_id, name, quantity FROM pantry_items ORDER BY id ASC")).fetchall()
                p_seen = {}
                for pid, puid, pname, pqty in p_rows:
                    pkey = (puid, (pname or "").strip().lower())
                    if pkey in p_seen:
                        prev_id, prev_qty = p_seen[pkey]
                        if pqty is not None:
                            new_qty = max(prev_qty or 0, pqty)
                            conn.execute(text("UPDATE pantry_items SET quantity = :q WHERE id = :id"), {"q": new_qty, "id": prev_id})
                            p_seen[pkey] = (prev_id, new_qty)
                        conn.execute(text("DELETE FROM pantry_items WHERE id = :id"), {"id": pid})
                    else:
                        p_seen[pkey] = (pid, pqty)
                conn.commit()
        except Exception as e_pantry:
            print(f"Pantry deduplication note: {e_pantry}")

        # Дедупликация и нормализация username к нижнему регистру
        try:
            if "users" in tables:
                u_rows = conn.execute(text("SELECT id, username FROM users")).fetchall()
                seen_usernames = {}
                for uid, uname in u_rows:
                    clean = (uname or "").strip()
                    if not clean:
                        continue
                    low = clean.lower()
                    if low in seen_usernames and seen_usernames[low] != uid:
                        print(f"Username normalization collision: id={uid} vs id={seen_usernames[low]}")
                        continue
                    seen_usernames[low] = uid
                    if clean != low:
                        conn.execute(
                            text("UPDATE users SET username = :low WHERE id = :id"),
                            {"low": low, "id": uid}
                        )
                conn.commit()
        except Exception as e_users:
            print(f"Username normalization note: {e_users}")

        # Дедупликация AI-кэша и уникальный индекс (user_id, pantry_hash)
        try:
            if "ai_chef_cache" in tables:
                conn.execute(text(
                    "DELETE FROM ai_chef_cache WHERE id NOT IN ("
                    "SELECT MAX(id) FROM ai_chef_cache GROUP BY COALESCE(user_id, -1), pantry_hash)"
                ))
                conn.execute(text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS ux_ai_chef_cache_user_pantry "
                    "ON ai_chef_cache (user_id, pantry_hash)"
                ))
                conn.commit()
        except Exception as e_cache:
            print(f"AI cache dedup note: {e_cache}")

        # Автоматическое шифрование существующих незашифрованных заметок и задач
        from app.services.crypto import encrypt_text, is_encrypted
        try:
            if "inbox_items" in tables:
                rows = conn.execute(text("SELECT id, raw_text FROM inbox_items WHERE raw_text IS NOT NULL")).fetchall()
                for row_id, raw_text in rows:
                    if raw_text and not is_encrypted(raw_text):
                        enc = encrypt_text(raw_text)
                        conn.execute(
                            text("UPDATE inbox_items SET raw_text = :enc WHERE id = :id"),
                            {"enc": enc, "id": row_id}
                        )
                conn.commit()
        except Exception as e_enc1:
            print(f"Inbox encryption note: {e_enc1}")

        try:
            if "tasks" in tables:
                t_rows = conn.execute(text("SELECT id, title, description FROM tasks WHERE title IS NOT NULL OR description IS NOT NULL")).fetchall()
                for row_id, title, desc in t_rows:
                    enc_title = encrypt_text(title) if (title and not is_encrypted(title)) else title
                    enc_desc = encrypt_text(desc) if (desc and not is_encrypted(desc)) else desc
                    if enc_title != title or enc_desc != desc:
                        conn.execute(
                            text("UPDATE tasks SET title = :title, description = :desc WHERE id = :id"),
                            {"title": enc_title, "desc": enc_desc, "id": row_id}
                        )
                conn.commit()
        except Exception as e_enc2:
            print(f"Tasks encryption note: {e_enc2}")
except Exception as e:
    print(f"Migration error (ignored if columns exist): {e}")

app = FastAPI(
    title="Duda API",
    description="Бэкенд для задач, буфера входящих, кладовой, рецептов и списка покупок с поддержкой виджетов",
    version="1.0.0",
    docs_url="/docs" if ENABLE_DOCS else None,
    redoc_url="/redoc" if ENABLE_DOCS else None,
    openapi_url="/openapi.json" if ENABLE_DOCS else None,
)

@app.on_event("startup")
async def on_startup():
    from app.services.inbox_buffer import inbox_buffer
    await inbox_buffer.start_worker()

# Разрешаем запросы от мобильного приложения (React Native) и локальных клиентов
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins(),
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_logging_middleware(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
    started = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
    response.headers["X-Request-ID"] = request_id
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    access_logger.info(json.dumps({
        "request_id": request_id,
        "method": request.method,
        "path": request.url.path,
        "status": response.status_code,
        "duration_ms": elapsed_ms,
        "client": request.headers.get("x-real-ip") or (request.client.host if request.client else None),
    }, ensure_ascii=False))
    return response

import sys
import traceback
from fastapi import Request
from fastapi.responses import JSONResponse

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    tb = traceback.format_exc()
    # Полный стек ошибки пишем исключительно во внутренний stderr контейнера
    print(f"[API ERROR] {request.method} {request.url.path}: {exc}\n{tb}", file=sys.stderr, flush=True)
    # Клиенту возвращаем нейтральное сообщение без раскрытия структуры сервера и БД
    return JSONResponse(
        status_code=500,
        content={"detail": "Внутренняя ошибка сервера"}
    )

app.include_router(auth.router, prefix="/api")
app.include_router(inbox.router, prefix="/api")
app.include_router(tasks.router, prefix="/api")
app.include_router(pantry.router, prefix="/api")
app.include_router(shopping.router, prefix="/api")
app.include_router(recipes.router, prefix="/api")

from typing import Optional
from fastapi import WebSocket, WebSocketDisconnect, Query, status as ws_status
import jwt
from app.auth import SECRET_KEY, ALGORITHM
from app.services.inbox_buffer import inbox_buffer

@app.websocket("/ws/tasks")
async def tasks_websocket(
    websocket: WebSocket,
    token: Optional[str] = Query(None)
):
    user_id = None
    if token:
        try:
            payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
            user_id = payload.get("user_id")
        except Exception:
            pass
    if not user_id:
        await websocket.accept()
        await websocket.close(code=ws_status.WS_1008_POLICY_VIOLATION)
        return

    await inbox_buffer.connect(websocket, user_id)
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        pass
    finally:
        inbox_buffer.disconnect(websocket, user_id)

import os
from fastapi import Request, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

# Статические файлы веб-интерфейса задач
static_dir = os.path.join(os.path.dirname(__file__), "static")
if os.path.exists(static_dir):
    app.mount("/static", StaticFiles(directory=static_dir), name="static")

@app.get("/")
def root(request: Request):
    index_file = os.path.join(static_dir, "index.html")
    host = request.headers.get("host", "").lower()
    accept = request.headers.get("accept", "").lower()

    # Отдаем веб-интерфейс задач при обращении через duda-tasks или из браузера (Accept: text/html)
    if os.path.exists(index_file) and ("duda-tasks" in host or "text/html" in accept):
        return FileResponse(index_file, media_type="text/html")

    return {
        "status": "online",
        "service": "Duda API",
        "docs": "/docs",
        "tasks_web": "/tasks",
        "download_apk": "/download/app.apk"
    }

@app.get("/status")
def status():
    return {
        "status": "online",
        "service": "Duda API",
        "docs": "/docs",
        "tasks_web": "/tasks",
        "download_apk": "/download/app.apk"
    }

@app.get("/healthz")
def healthz():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"status": "ok"}
    except Exception:
        raise HTTPException(status_code=503, detail="unavailable")


@app.get("/tasks")
def tasks_web_page():
    index_file = os.path.join(static_dir, "index.html")
    if os.path.exists(index_file):
        return FileResponse(index_file, media_type="text/html")
    raise HTTPException(status_code=404, detail="Веб-интерфейс задач не найден")

@app.get("/download/app.apk")
def download_apk():
    # Ищем APK файл в папке /app/data/Duda.apk, /app/data/LifePantry.apk или локальной data/
    candidates = [
        os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "Duda.apk"),
        "/app/data/Duda.apk",
        os.path.join(os.getcwd(), "data", "Duda.apk"),
        os.path.join(os.path.dirname(os.path.dirname(__file__)), "data", "LifePantry.apk"),
        "/app/data/LifePantry.apk",
        os.path.join(os.getcwd(), "data", "LifePantry.apk")
    ]
    for apk_path in candidates:
        if os.path.exists(apk_path):
            return FileResponse(
                path=apk_path,
                filename="Duda.apk",
                media_type="application/vnd.android.package-archive"
            )
    raise HTTPException(status_code=404, detail="Файл APK еще не загружен на сервер")

