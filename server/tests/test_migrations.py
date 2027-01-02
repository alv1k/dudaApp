import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent.parent


class TestMigrations(unittest.TestCase):
    def _run_python(self, code, db_url):
        env = os.environ.copy()
        env["DATABASE_URL"] = db_url
        env["PYTHONPATH"] = str(SERVER_DIR)
        proc = subprocess.run(
            [sys.executable, "-c", code],
            cwd=str(SERVER_DIR),
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        self.assertEqual(proc.returncode, 0, f"stdout={proc.stdout}\nstderr={proc.stderr}")

    def _table_columns(self, db_path, table):
        conn = sqlite3.connect(db_path)
        try:
            return {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}
        finally:
            conn.close()

    def test_fresh_database_upgrades_to_head(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_path = os.path.join(tmp, "fresh.db")
            db_url = f"sqlite:////{db_path.lstrip('/')}"
            self._run_python("from app.migrate import main; main()", db_url)

            conn = sqlite3.connect(db_path)
            try:
                rev = conn.execute("SELECT version_num FROM alembic_version").fetchone()[0]
                tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            finally:
                conn.close()
            self.assertEqual(rev, "0002_sync_v2")
            self.assertTrue({"users", "tasks", "inbox_items", "pantry_items",
                             "shopping_items", "recipes", "recipe_ingredients",
                             "user_settings", "ai_chef_cache"} <= tables)
            cols = self._table_columns(db_path, "tasks")
            self.assertTrue({"updated_at", "deleted_at", "version", "client_uid"} <= cols)

    def test_existing_database_is_stamped_and_upgraded(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_path = os.path.join(tmp, "legacy.db")
            db_url = f"sqlite:////{db_path.lstrip('/')}"
            # Создаём схему уровня baseline и имитируем БД без alembic_version
            self._run_python(
                "from alembic import command; from app.migrate import build_config; "
                "command.upgrade(build_config(), '0001_baseline')",
                db_url,
            )
            conn = sqlite3.connect(db_path)
            try:
                conn.execute("DROP TABLE alembic_version")
                conn.execute(
                    "INSERT INTO users (id, username, hashed_password, created_at) "
                    "VALUES (1, 'legacy', 'x', '2026-01-01 00:00:00')"
                )
                conn.execute(
                    "INSERT INTO tasks (id, user_id, title, timeframe, removed, created_at) "
                    "VALUES (10, 1, 'Старая задача', 'today', 1, '2026-01-01 00:00:00')"
                )
                conn.execute(
                    "INSERT INTO tasks (id, user_id, title, timeframe, removed, created_at) "
                    "VALUES (11, 1, 'Активная задача', 'today', 0, '2026-01-02 00:00:00')"
                )
                conn.commit()
            finally:
                conn.close()

            self._run_python("from app.migrate import main; main()", db_url)

            conn = sqlite3.connect(db_path)
            try:
                rev = conn.execute("SELECT version_num FROM alembic_version").fetchone()[0]
                rows = conn.execute(
                    "SELECT id, version, updated_at, deleted_at FROM tasks ORDER BY id"
                ).fetchall()
            finally:
                conn.close()
            self.assertEqual(rev, "0002_sync_v2")
            removed_row, active_row = rows
            self.assertEqual(removed_row[1], 1)
            self.assertIsNotNone(removed_row[2])
            self.assertIsNotNone(removed_row[3])
            self.assertEqual(active_row[1], 1)
            self.assertIsNotNone(active_row[2])
            self.assertIsNone(active_row[3])


if __name__ == "__main__":
    unittest.main()
