import asyncio
import time
from typing import Dict, List, Optional, Set, Tuple, Any
from fastapi import WebSocket

class InMemoryRedisStore:
    """
    Высокопроизводительное in-memory хранилище (Redis-подобное) в RAM:
    1. Key-Value кэш со сроком жизни (TTL) и автоматической очисткой (O(1)).
    2. Хранение и отслеживание состояний асинхронных задач (Task States).
    3. Асинхронная очередь событий (asyncio.Queue) для упреждающей пре-генерации рецептов.
    4. WebSocket Pub/Sub менеджер для мгновенной доставки событий на клиенты.
    5. Быстрая дедупликация заметок буфера входящих.
    """

    def __init__(self):
        # Хранилище активных WebSocket соединений: {user_id: Set[WebSocket]}
        self._connections: Dict[Optional[int], Set[WebSocket]] = {}
        # RAM-кэш недавних отправок: {(user_id, raw_text, source): timestamp}
        self._dedup_cache: Dict[Tuple[Optional[int], str, str], float] = {}
        # Универсальное key-value хранилище: {key: (value, expire_timestamp)}
        self._kv_store: Dict[str, Tuple[Any, Optional[float]]] = {}
        # Хранилище состояний задач: {task_id: dict}
        self._tasks: Dict[str, dict] = {}
        # Асинхронная очередь для фоновых задач
        self.event_queue: asyncio.Queue = asyncio.Queue()
        self._worker_task: Optional[asyncio.Task] = None

    # --- Key-Value Cache (Redis-like GET/SET/DELETE) ---
    def set(self, key: str, value: Any, ttl_sec: Optional[float] = None):
        """Сохранить значение в кэш с опциональным TTL в секундах."""
        expire_at = (time.time() + ttl_sec) if ttl_sec is not None else None
        self._kv_store[key] = (value, expire_at)
        self._evict_expired()

    def get(self, key: str) -> Optional[Any]:
        """Получить значение из кэша. Если TTL истек — удаляет и возвращает None."""
        item = self._kv_store.get(key)
        if not item:
            return None
        value, expire_at = item
        if expire_at is not None and time.time() > expire_at:
            self._kv_store.pop(key, None)
            return None
        return value

    def delete(self, key: str):
        """Удалить ключ из кэша."""
        self._kv_store.pop(key, None)

    def _evict_expired(self):
        """Очистка устаревших ключей."""
        if len(self._kv_store) > 200:
            now = time.time()
            expired_keys = [k for k, (_, exp) in self._kv_store.items() if exp is not None and now > exp]
            for k in expired_keys:
                self._kv_store.pop(k, None)

    # --- Task Queue & States (Redis Tasks) ---
    def set_task(self, task_id: str, state: dict, ttl_sec: float = 900):
        """Сохранить состояние задачи в RAM."""
        state["created_at"] = time.time()
        state["expire_at"] = time.time() + ttl_sec
        self._tasks[task_id] = state

    def get_task(self, task_id: str) -> Optional[dict]:
        """Получить состояние задачи по task_id."""
        task = self._tasks.get(task_id)
        if not task:
            return None
        if time.time() > task.get("expire_at", float("inf")):
            self._tasks.pop(task_id, None)
            return None
        return task

    def update_task(self, task_id: str, **kwargs) -> Optional[dict]:
        """Обновить поля задачи (stage, progress, status, result)."""
        task = self._tasks.get(task_id)
        if task:
            task.update(kwargs)
            return task
        return None

    # --- Inbox Deduplication & WebSocket (Legacy compatibility) ---
    def is_duplicate(self, user_id: Optional[int], raw_text: str, source: str, window_sec: float = 2.5) -> bool:
        """Проверяет дубликаты в памяти за последние window_sec секунд."""
        now = time.time()
        key = (user_id, raw_text.strip().lower(), source)
        last_time = self._dedup_cache.get(key)
        if last_time and (now - last_time) < window_sec:
            return True
        return False

    def record_entry(self, user_id: Optional[int], raw_text: str, source: str):
        """Запоминает отправку и очищает устаревшие ключи из памяти."""
        now = time.time()
        key = (user_id, raw_text.strip().lower(), source)
        self._dedup_cache[key] = now

        # Периодическая очистка старых ключей (> 30 сек)
        if len(self._dedup_cache) > 100:
            threshold = now - 30.0
            self._dedup_cache = {k: v for k, v in self._dedup_cache.items() if v > threshold}

    async def connect(self, websocket: WebSocket, user_id: Optional[int]):
        await websocket.accept()
        if user_id not in self._connections:
            self._connections[user_id] = set()
        self._connections[user_id].add(websocket)

    def disconnect(self, websocket: WebSocket, user_id: Optional[int]):
        if user_id in self._connections:
            self._connections[user_id].discard(websocket)
            if not self._connections[user_id]:
                del self._connections[user_id]

    async def broadcast_event(self, user_id: Optional[int], event_type: str, data: dict):
        """Мгновенно пушит событие всем активным экранам пользователя."""
        connections = self._connections.get(user_id, set())
        if not connections:
            return

        payload = {
            "type": event_type,
            "data": data,
            "timestamp": time.time(),
        }

        dead_connections = set()
        for ws in list(connections):
            try:
                await ws.send_json(payload)
            except Exception:
                dead_connections.add(ws)

        for dead in dead_connections:
            self.disconnect(dead, user_id)

    # --- Rate Limiter (Token-Bucket / Sliding Window) ---
    def check_rate_limit(self, key: str, max_requests: int, window_sec: int) -> Tuple[bool, int]:
        """
        Sliding-window rate limiter в памяти RAM.
        key: уникальный ключ (например 'auth:192.168.1.1' или 'ai_chef:user_12')
        max_requests: максимальное число запросов в течение window_sec
        window_sec: временное окно в секундах
        Возвращает (is_allowed, retry_after_seconds_or_remaining).
        """
        now = time.time()
        store_key = f"ratelimit:{key}"
        timestamps: List[float] = self.get(store_key) or []
        # Оставляем только те отметки времени, что попали в текущее окно
        valid_ts = [ts for ts in timestamps if (now - ts) < window_sec]
        if len(valid_ts) >= max_requests:
            oldest_ts = valid_ts[0]
            retry_after = max(1, int(window_sec - (now - oldest_ts)))
            return False, retry_after

        valid_ts.append(now)
        # Сохраняем с TTL равным длительности окна
        self.set(store_key, valid_ts, ttl_sec=float(window_sec))
        return True, max_requests - len(valid_ts)

    async def start_worker(self):
        """Запуск фонового обработчика очереди событий."""
        if self._worker_task is None or self._worker_task.done():
            self._worker_task = asyncio.create_task(self._process_queue())

    async def _process_queue(self):
        while True:
            try:
                event = await self.event_queue.get()
                event_type = event.get("type") if isinstance(event, dict) else None
                if event_type == "PREGEN_CHEF":
                    from app.services.ai_chef import trigger_pregenerate_chef_advice
                    await trigger_pregenerate_chef_advice(event.get("user_id"), event.get("items", []))
                self.event_queue.task_done()
            except asyncio.CancelledError:
                break
            except Exception as e:
                print(f"[INBOX_BUFFER] Worker error: {e}")

# Синглтон-хранилище
inbox_buffer = InMemoryRedisStore()
