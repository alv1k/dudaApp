import asyncio
import time
from typing import Dict, List, Optional, Set, Tuple
from fastapi import WebSocket

class InboxBufferManager:
    """
    In-memory буфер и менеджер реального времени для входящих мыслей/заметок:
    1. Ультрабыстрая дедупликация в RAM (без лишних дисковых запросов).
    2. WebSocket Connection Manager для мгновенной доставки новых заметок на устройства.
    3. Асинхронная очередь событий (asyncio.Queue) для фоновых задач (AI-триаж, индексация).
    """

    def __init__(self):
        # Хранилище активных WebSocket соединений: {user_id: Set[WebSocket]}
        self._connections: Dict[Optional[int], Set[WebSocket]] = {}
        # RAM-кэш недавних отправок: {(user_id, raw_text, source): timestamp}
        self._dedup_cache: Dict[Tuple[Optional[int], str, str], float] = {}
        # Асинхронная очередь для фоновых задач
        self.event_queue: asyncio.Queue = asyncio.Queue()
        self._worker_task: Optional[asyncio.Task] = None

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

    async def start_worker(self):
        """Запуск фонового обработчика очереди событий."""
        if self._worker_task is None or self._worker_task.done():
            self._worker_task = asyncio.create_task(self._process_queue())

    async def _process_queue(self):
        while True:
            try:
                task = await self.event_queue.get()
                # Здесь можно выполнять фоновые операции (например, AI-классификацию)
                self.event_queue.task_done()
            except asyncio.CancelledError:
                break
            except Exception as e:
                print(f"Error in inbox_buffer worker: {e}")

inbox_buffer = InboxBufferManager()
