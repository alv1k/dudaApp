import os
import sys
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models.entities import Task, User
from app.routers import sync as sync_router
from app.routers.sync import SyncChange, SyncPushRequest


class TestSyncV2(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(bind=self.engine)
        Session = sessionmaker(bind=self.engine)
        self.db = Session()
        self.user = User(id=1, username="sync_user", hashed_password="x")
        self.other = User(id=2, username="other_user", hashed_password="x")
        self.db.add_all([self.user, self.other])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def push(self, changes, user=None):
        payload = SyncPushRequest(changes=[SyncChange(**c) for c in changes])
        return sync_router.push_sync(payload, current_user=user or self.user, db=self.db)

    def pull(self, since=None, user=None):
        return sync_router.pull_sync(since=since, current_user=user or self.user, db=self.db)

    def test_push_create_update_conflict_delete_revive(self):
        res = self.push([{
            "entity": "tasks",
            "client_uid": "c1",
            "data": {"title": "Задача 1", "timeframe": "today"},
        }])
        self.assertEqual(res.results[0].status, "ok")
        self.assertEqual(res.results[0].version, 1)
        task_id = res.results[0].id
        self.assertIsNotNone(task_id)

        pulled = self.pull()
        self.assertEqual(len(pulled["entities"]["tasks"]), 1)
        self.assertEqual(pulled["entities"]["tasks"][0]["client_uid"], "c1")

        updated = self.push([{
            "entity": "tasks",
            "id": task_id,
            "client_uid": "c1",
            "base_version": 1,
            "data": {"title": "Задача 2"},
        }])
        self.assertEqual(updated.results[0].status, "ok")
        self.assertEqual(updated.results[0].version, 2)

        conflict = self.push([{
            "entity": "tasks",
            "id": task_id,
            "base_version": 1,
            "data": {"title": "Устаревшая правка"},
        }])
        self.assertEqual(conflict.results[0].status, "conflict")
        self.assertEqual(conflict.results[0].version, 2)
        self.assertEqual(conflict.results[0].record["title"], "Задача 2")

        deleted = self.push([{
            "entity": "tasks",
            "id": task_id,
            "base_version": 2,
            "op": "delete",
        }])
        self.assertEqual(deleted.results[0].status, "ok")
        self.assertIsNotNone(deleted.results[0].record["deleted_at"])
        self.assertTrue(deleted.results[0].record["removed"])

        pulled_deleted = self.pull()
        self.assertIsNotNone(pulled_deleted["entities"]["tasks"][0]["deleted_at"])

        revived = self.push([{
            "entity": "tasks",
            "client_uid": "c1",
            "base_version": deleted.results[0].version,
            "data": {"title": "Возврат"},
        }])
        self.assertEqual(revived.results[0].status, "ok")
        self.assertIsNone(revived.results[0].record["deleted_at"])
        self.assertEqual(revived.results[0].record["title"], "Возврат")

    def test_pull_since_is_incremental(self):
        first = self.push([{"entity": "tasks", "client_uid": "a", "data": {"title": "A"}}])
        self.assertEqual(first.results[0].status, "ok")
        server_time = self.pull()["server_time"].isoformat()

        second = self.push([{"entity": "shopping_items", "client_uid": "b", "data": {"name": "Хлеб"}}])
        self.assertEqual(second.results[0].status, "ok")

        delta = self.pull(since=server_time)
        self.assertEqual(delta["entities"]["tasks"], [])
        self.assertEqual(len(delta["entities"]["shopping_items"]), 1)
        self.assertEqual(delta["entities"]["shopping_items"][0]["name"], "Хлеб")

    def test_validation_and_user_isolation(self):
        bad_entity = self.push([{"entity": "unknown", "data": {}}])
        self.assertEqual(bad_entity.results[0].status, "error")

        missing = self.push([{"entity": "tasks", "client_uid": "x", "data": {}}])
        self.assertEqual(missing.results[0].status, "error")

        created = self.push([{"entity": "tasks", "client_uid": "own", "data": {"title": "Моя"}}])
        task_id = created.results[0].id

        foreign = self.push([{
            "entity": "tasks",
            "id": task_id,
            "data": {"title": "Чужая правка"},
        }], user=self.other)
        self.assertEqual(foreign.results[0].status, "ok")
        self.assertNotEqual(foreign.results[0].id, task_id)

        owner_task = self.db.query(Task).filter(Task.id == task_id).first()
        self.db.refresh(owner_task)
        self.assertEqual(owner_task.title, "Моя")
        self.assertEqual(owner_task.user_id, self.user.id)

    def test_recipe_with_ingredients_sync(self):
        created = self.push([{
            "entity": "recipes",
            "client_uid": "r1",
            "data": {
                "title": "Суп",
                "instructions": "Варить",
                "ingredients": [
                    {"name": "Картофель", "quantity": 500, "unit": "г"},
                    {"name": "Вода", "quantity": 1, "unit": "л"},
                ],
            },
        }])
        self.assertEqual(created.results[0].status, "ok")
        recipe_id = created.results[0].id
        self.assertEqual(len(created.results[0].record["ingredients"]), 2)

        updated = self.push([{
            "entity": "recipes",
            "id": recipe_id,
            "client_uid": "r1",
            "base_version": created.results[0].version,
            "data": {"ingredients": [{"name": "Картофель", "quantity": 300, "unit": "г"}]},
        }])
        self.assertEqual(updated.results[0].status, "ok")
        self.assertGreater(updated.results[0].version, created.results[0].version)
        self.assertEqual(len(updated.results[0].record["ingredients"]), 1)

        pulled = self.pull()
        recipe = [r for r in pulled["entities"]["recipes"] if r["id"] == recipe_id][0]
        self.assertEqual(recipe["title"], "Суп")
        self.assertEqual(len(recipe["ingredients"]), 1)

    def test_orm_updates_bump_version_and_timestamp(self):
        task = Task(user_id=self.user.id, title="ORM-задача")
        self.db.add(task)
        self.db.commit()
        self.db.refresh(task)
        self.assertEqual(task.version, 1)
        first_updated = task.updated_at

        task.title = "ORM-задача 2"
        self.db.commit()
        self.db.refresh(task)
        self.assertEqual(task.version, 2)
        self.assertGreaterEqual(task.updated_at, first_updated)

        task.deleted_at = task.updated_at
        self.db.commit()
        self.db.refresh(task)
        self.assertEqual(task.version, 3)


if __name__ == "__main__":
    unittest.main()
