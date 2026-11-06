import unittest
import os
import sys

# Ensure server package can be imported
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from app.database import Base
from app.models.entities import InboxItem, Task, User
from app.services.crypto import encrypt_text, decrypt_text, is_encrypted

class TestNotesEncryption(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(bind=self.engine)
        Session = sessionmaker(bind=self.engine)
        self.db = Session()

        self.user = User(id=1, username="testuser", hashed_password="hashed_pw")
        self.db.add(self.user)
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_crypto_functions(self):
        sample = "Секретная заметка 123"
        enc = encrypt_text(sample)
        self.assertNotEqual(sample, enc)
        self.assertTrue(is_encrypted(enc))
        self.assertFalse(is_encrypted(sample))
        self.assertEqual(decrypt_text(enc), sample)
        # Idempotent
        self.assertEqual(encrypt_text(enc), enc)
        # Plaintext safety
        self.assertEqual(decrypt_text(sample), sample)

    def test_inbox_item_encrypted_at_rest(self):
        item = InboxItem(user_id=1, raw_text="Заметка в инбокс")
        self.db.add(item)
        self.db.commit()
        self.db.refresh(item)

        # Transparently decrypted through ORM
        self.assertEqual(item.raw_text, "Заметка в инбокс")

        # In raw database, it must be encrypted
        with self.engine.connect() as conn:
            raw_val = conn.execute(
                text("SELECT raw_text FROM inbox_items WHERE id = :id"),
                {"id": item.id}
            ).scalar()
            self.assertTrue(raw_val.startswith("gAAAAA"))
            self.assertNotEqual(raw_val, "Заметка в инбокс")

    def test_task_title_and_description_encrypted_at_rest(self):
        task = Task(user_id=1, title="Секретное дело", description="Подробности дела")
        self.db.add(task)
        self.db.commit()
        self.db.refresh(task)

        # ORM read
        self.assertEqual(task.title, "Секретное дело")
        self.assertEqual(task.description, "Подробности дела")

        # Raw DB check
        with self.engine.connect() as conn:
            row = conn.execute(
                text("SELECT title, description FROM tasks WHERE id = :id"),
                {"id": task.id}
            ).fetchone()
            self.assertTrue(row[0].startswith("gAAAAA"))
            self.assertTrue(row[1].startswith("gAAAAA"))

    def test_backward_compatibility_with_legacy_unencrypted(self):
        # Insert raw unencrypted text directly
        with self.engine.connect() as conn:
            conn.execute(
                text("INSERT INTO inbox_items (id, user_id, raw_text, source, is_processed) VALUES (100, 1, 'Старый текст', 'text', 0)")
            )
            conn.commit()

        item = self.db.query(InboxItem).filter(InboxItem.id == 100).first()
        self.assertEqual(item.raw_text, "Старый текст")

    def test_e2ee_envelope_storage_and_retrieval(self):
        # Client sends client-encrypted E2EE envelope
        e2ee_cipher = "ENC:v1:c29tZV9pdl8xMmJ5dGVz:Y2lwaGVydGV4dF93aXRoX3RhZ18xNmJ5dGVz"
        item = InboxItem(user_id=1, raw_text=e2ee_cipher)
        self.db.add(item)
        self.db.commit()
        self.db.refresh(item)

        # In ORM, the exact E2EE envelope is preserved
        self.assertEqual(item.raw_text, e2ee_cipher)

        # In raw database, it has additional server-side Fernet protection
        with self.engine.connect() as conn:
            raw_val = conn.execute(
                text("SELECT raw_text FROM inbox_items WHERE id = :id"),
                {"id": item.id}
            ).scalar()
            self.assertTrue(raw_val.startswith("gAAAAA"))
            self.assertNotEqual(raw_val, e2ee_cipher)

if __name__ == "__main__":
    unittest.main()
