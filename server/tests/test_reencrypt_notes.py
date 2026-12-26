import importlib.util
import os
import sqlite3
import tempfile
import unittest

from cryptography.fernet import Fernet

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT_PATH = os.path.join(BASE_DIR, "scripts", "reencrypt_notes.py")
spec = importlib.util.spec_from_file_location("reencrypt_notes", SCRIPT_PATH)
reencrypt_notes = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reencrypt_notes)


class TestReencryptNotes(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmp.name, "app.db")
        self.old_key = "old-jwt-secret-for-tests"
        self.new_key = Fernet.generate_key().decode()
        self.old_fernet = reencrypt_notes.fernet_from_secret(self.old_key)
        self.new_fernet = Fernet(self.new_key.encode())
        conn = sqlite3.connect(self.db_path)
        conn.execute("CREATE TABLE inbox_items (id INTEGER PRIMARY KEY, raw_text TEXT)")
        conn.execute("CREATE TABLE tasks (id INTEGER PRIMARY KEY, title TEXT, description TEXT)")
        conn.commit()
        conn.close()

    def tearDown(self):
        self.tmp.cleanup()

    def _insert(self, table, columns, values):
        conn = sqlite3.connect(self.db_path)
        placeholders = ",".join("?" for _ in values)
        conn.execute(f"INSERT INTO {table} ({','.join(columns)}) VALUES ({placeholders})", values)
        conn.commit()
        conn.close()

    def _fetch(self, sql):
        conn = sqlite3.connect(self.db_path)
        rows = conn.execute(sql).fetchall()
        conn.close()
        return rows

    def test_reencrypts_all_encrypted_fields_and_plaintext(self):
        self._insert("inbox_items", ("id", "raw_text"), (1, self.old_fernet.encrypt("Заметка".encode()).decode()))
        self._insert("tasks", ("id", "title", "description"), (
            1,
            self.old_fernet.encrypt("Дело".encode()).decode(),
            self.old_fernet.encrypt("Описание".encode()).decode(),
        ))
        self._insert("tasks", ("id", "title", "description"), (2, "Старый открытый заголовок", ""))
        self._insert("tasks", ("id", "title", "description"), (3, self.new_fernet.encrypt("Уже новый".encode()).decode(), None))

        stats = reencrypt_notes.reencrypt_database(self.db_path, self.old_key, self.new_key)

        self.assertEqual(stats["scanned"], 5)
        self.assertEqual(stats["migrated"], 4)
        self.assertEqual(stats["already_new"], 1)
        self.assertEqual(stats["plaintext_encrypted"], 1)

        inbox_val = self._fetch("SELECT raw_text FROM inbox_items WHERE id=1")[0][0]
        self.assertEqual(self.new_fernet.decrypt(inbox_val.encode()).decode(), "Заметка")
        title, desc = self._fetch("SELECT title, description FROM tasks WHERE id=1")[0]
        self.assertEqual(self.new_fernet.decrypt(title.encode()).decode(), "Дело")
        self.assertEqual(self.new_fernet.decrypt(desc.encode()).decode(), "Описание")
        plain = self._fetch("SELECT title FROM tasks WHERE id=2")[0][0]
        self.assertEqual(self.new_fernet.decrypt(plain.encode()).decode(), "Старый открытый заголовок")
        existing_new = self._fetch("SELECT title FROM tasks WHERE id=3")[0][0]
        self.assertEqual(self.new_fernet.decrypt(existing_new.encode()).decode(), "Уже новый")
        empty_desc = self._fetch("SELECT description FROM tasks WHERE id=2")[0][0]
        self.assertEqual(empty_desc, "")

    def test_undecryptable_value_rolls_back(self):
        old_val = self.old_fernet.encrypt("ok".encode()).decode()
        self._insert("inbox_items", ("id", "raw_text"), (1, old_val))
        self._insert("inbox_items", ("id", "raw_text"), (2, "gAAAAA_corrupted_value"))

        with self.assertRaises(RuntimeError):
            reencrypt_notes.reencrypt_database(self.db_path, self.old_key, self.new_key)

        rows = self._fetch("SELECT id, raw_text FROM inbox_items ORDER BY id")
        self.assertEqual(rows[0][1], old_val)
        self.assertEqual(rows[1][1], "gAAAAA_corrupted_value")


if __name__ == "__main__":
    unittest.main()
