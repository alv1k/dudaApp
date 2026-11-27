import asyncio
import logging
from typing import Dict, Set
from fastapi import WebSocket

logger = logging.getLogger("duda.task_notifier")


class TaskNotifier:
    def __init__(self):
        # user_id -> Set[WebSocket]
        self._connections: Dict[int, Set[WebSocket]] = {}
        self._lock = asyncio.Lock()

    async def connect(self, user_id: int, websocket: WebSocket):
        await websocket.accept()
        async with self._lock:
            if user_id not in self._connections:
                self._connections[user_id] = set()
            self._connections[user_id].add(websocket)
        logger.info(f"WebSocket connected for user_id={user_id}. Active: {len(self._connections[user_id])}")

    async def disconnect(self, user_id: int, websocket: WebSocket):
        async with self._lock:
            if user_id in self._connections:
                self._connections[user_id].discard(websocket)
                if not self._connections[user_id]:
                    del self._connections[user_id]
        logger.info(f"WebSocket disconnected for user_id={user_id}")

    async def notify_user(self, user_id: int, event: dict = None):
        """Асинхронная отправка события клиентам пользователя."""
        if not user_id:
            return
        if event is None:
            event = {"type": "TASKS_CHANGED"}

        async with self._lock:
            sockets = list(self._connections.get(user_id, []))

        if not sockets:
            return

        dead_sockets = []
        for ws in sockets:
            try:
                await ws.send_json(event)
            except Exception as e:
                logger.warning(f"Failed to send WS message to user_id={user_id}: {e}")
                dead_sockets.append(ws)

        if dead_sockets:
            async with self._lock:
                if user_id in self._connections:
                    for ws in dead_sockets:
                        self._connections[user_id].discard(ws)
                    if not self._connections[user_id]:
                        del self._connections[user_id]

    def notify_user_sync(self, user_id: int, event: dict = None):
        """Синхронный вызов для обычных def эндпоинтов FastAPI."""
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(self.notify_user(user_id, event))
        except RuntimeError:
            # Если нет запущенного event loop в текущем потоке
            try:
                new_loop = asyncio.new_event_loop()
                new_loop.run_until_complete(self.notify_user(user_id, event))
                new_loop.close()
            except Exception as ex:
                logger.error(f"Error notifying user sync: {ex}")


task_notifier = TaskNotifier()
