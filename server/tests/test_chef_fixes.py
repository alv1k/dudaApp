import asyncio
import os
import sys
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.schemas.dto import AIChefRecipeIdea, AIChefResponse
from app.services import ai_chef
from app.services.inbox_buffer import inbox_buffer


class TestChefKeysAndCache(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(bind=self.engine)
        self.Session = sessionmaker(bind=self.engine)
        self.db = self.Session()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()
        inbox_buffer.delete("chef_cache:1:hash-1")
        inbox_buffer.delete("chef_cache:2:hash-1")

    def test_task_key_is_user_scoped(self):
        self.assertEqual(ai_chef.chef_task_key(1, "abc"), "1:abc")
        self.assertEqual(ai_chef.chef_task_key(1, "abc"), ai_chef.chef_task_key(1, "abc"))
        self.assertNotEqual(ai_chef.chef_task_key(1, "abc"), ai_chef.chef_task_key(2, "abc"))

    def test_l1_cache_is_isolated_per_user(self):
        resp = AIChefResponse(
            chef_greeting="Привет",
            ideas=[AIChefRecipeIdea(id="1", title="Блюдо", description="d", instructions="i")],
        )
        ai_chef.save_cached_chef_advice("hash-1", resp, self.db, user_id=1)

        own = ai_chef.get_cached_chef_advice("hash-1", self.db, user_id=1)
        foreign = ai_chef.get_cached_chef_advice("hash-1", self.db, user_id=2)
        self.assertIsNotNone(own)
        self.assertEqual(own.chef_greeting, "Привет")
        self.assertIsNone(foreign)


class TestChefTaskLifecycle(unittest.IsolatedAsyncioTestCase):
    async def test_generation_cleans_task_key_and_records_owner(self):
        task_id = "task-1"
        p_hash = "pantry-hash"
        key = ai_chef.chef_task_key(42, p_hash)
        ai_chef.active_hash_tasks[key] = task_id
        fallback = AIChefResponse(chef_greeting="g", ideas=[], is_fallback=True)

        try:
            with patch.object(ai_chef, "generate_chef_advice", new=AsyncMock(return_value=fallback)):
                await ai_chef.run_chef_generation_task(task_id, [{"name": "рис", "quantity": 1}], p_hash, user_id=42)

            self.assertNotIn(key, ai_chef.active_hash_tasks)
            state = ai_chef.get_task_state(task_id)
            self.assertEqual(state["user_id"], 42)
            self.assertEqual(state["status"], "ready")
        finally:
            ai_chef.active_hash_tasks.pop(key, None)
            inbox_buffer._tasks.pop(task_id, None)

    async def test_pregeneration_debounces_burst(self):
        first = [{"name": "рис", "quantity": 1}]
        second = [{"name": "рис", "quantity": 2}]
        try:
            with patch.object(ai_chef, "PREGEN_DEBOUNCE_SEC", 0.05), \
                    patch.object(ai_chef, "trigger_pregenerate_chef_advice", new=AsyncMock()) as trigger:
                await ai_chef.schedule_pregenerate_chef_advice(91, first)
                await ai_chef.schedule_pregenerate_chef_advice(91, second)
                await asyncio.sleep(0.2)

            trigger.assert_awaited_once_with(91, second)
            self.assertNotIn(91, ai_chef._pending_pregen)
            self.assertNotIn(91, ai_chef._pregen_timers)
        finally:
            pending = ai_chef._pregen_timers.pop(91, None)
            if pending:
                pending.cancel()
            ai_chef._pending_pregen.pop(91, None)

    async def test_pregeneration_dedupes_user_scoped_task(self):
        items = [{"name": "рис", "quantity": 2, "unit": "кг"}]
        p_hash = ai_chef.compute_pantry_hash(items)
        key = ai_chef.chef_task_key(77, p_hash)
        created = []

        def fake_create_task(coro):
            created.append(coro)
            coro.close()
            return MagicMock()

        session_cm = MagicMock()
        try:
            with patch("app.database.SessionLocal", return_value=session_cm), \
                    patch.object(ai_chef, "get_cached_chef_advice", return_value=None), \
                    patch.object(ai_chef.asyncio, "create_task", side_effect=fake_create_task) as create_task:
                await ai_chef.trigger_pregenerate_chef_advice(77, items)
                await ai_chef.trigger_pregenerate_chef_advice(77, items)

            self.assertEqual(create_task.call_count, 1)
            self.assertEqual(len(created), 1)
            self.assertIn(key, ai_chef.active_hash_tasks)
        finally:
            ai_chef.active_hash_tasks.pop(key, None)
            inbox_buffer.delete("ratelimit:ai_chef_pregeneration:77")


if __name__ == "__main__":
    unittest.main()
