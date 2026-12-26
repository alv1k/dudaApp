import os
import sys
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE_DIR)

import jwt
from fastapi import WebSocketDisconnect

from app.routers import inbox


class DummyWebSocket:
    def __init__(self):
        self.accepted = False
        self.close_code = None
        self.events = []

    async def accept(self):
        self.accepted = True
        self.events.append("accept")

    async def close(self, code=1000, reason=None):
        self.close_code = code
        self.events.append(("close", code))

    async def receive_text(self):
        raise WebSocketDisconnect()

    async def send_text(self, text):
        pass


class TestWebSocketAuth(unittest.IsolatedAsyncioTestCase):
    async def assert_rejected(self, token, db=None):
        ws = DummyWebSocket()
        await inbox.inbox_websocket(ws, token=token, db=db)
        self.assertTrue(ws.accepted)
        self.assertEqual(ws.close_code, 1008)
        self.assertEqual(ws.events, ["accept", ("close", 1008)])

    async def test_missing_token_rejected_with_policy_violation(self):
        await self.assert_rejected(None, db=MagicMock())

    async def test_invalid_token_rejected_with_policy_violation(self):
        await self.assert_rejected("not-a-jwt", db=MagicMock())

    async def test_expired_token_rejected_with_policy_violation(self):
        with patch.object(inbox, "SECRET_KEY", "test-secret-key-for-unit-tests-012345"):
            expired = jwt.encode(
                {"sub": "alice", "exp": datetime.now(timezone.utc) - timedelta(minutes=1)},
                "test-secret-key-for-unit-tests-012345",
                algorithm=inbox.ALGORITHM,
            )
        await self.assert_rejected(expired, db=MagicMock())

    async def test_unknown_user_rejected_with_policy_violation(self):
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None
        with patch.object(inbox, "SECRET_KEY", "test-secret-key-for-unit-tests-012345"):
            token = jwt.encode(
                {"sub": "ghost", "exp": datetime.now(timezone.utc) + timedelta(hours=1)},
                "test-secret-key-for-unit-tests-012345",
                algorithm=inbox.ALGORITHM,
            )
        await self.assert_rejected(token, db=db)

    async def test_valid_token_connects_and_disconnects(self):
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = MagicMock(id=7)
        ws = DummyWebSocket()
        with patch.object(inbox, "SECRET_KEY", "test-secret-key-for-unit-tests-012345"), \
                patch.object(inbox.inbox_buffer, "connect", new=AsyncMock()) as connect, \
                patch.object(inbox.inbox_buffer, "disconnect", new=MagicMock()) as disconnect:
            token = jwt.encode(
                {"sub": "alice", "exp": datetime.now(timezone.utc) + timedelta(hours=1)},
                "test-secret-key-for-unit-tests-012345",
                algorithm=inbox.ALGORITHM,
            )
            await inbox.inbox_websocket(ws, token=token, db=db)
        connect.assert_awaited_once_with(ws, 7)
        disconnect.assert_called_once_with(ws, 7)
        self.assertIsNone(ws.close_code)


if __name__ == "__main__":
    unittest.main()
