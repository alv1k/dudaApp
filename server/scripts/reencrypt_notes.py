#!/usr/bin/env python3
import argparse
import base64
import hashlib
import json
import os
import sqlite3
import sys

from cryptography.fernet import Fernet, InvalidToken

TARGETS = (
    ("inbox_items", "raw_text"),
    ("tasks", "title"),
    ("tasks", "description"),
)


def fernet_from_secret(raw_key: str) -> Fernet:
    try:
        return Fernet(raw_key.encode("utf-8"))
    except Exception:
        derived = base64.urlsafe_b64encode(hashlib.sha256(raw_key.encode("utf-8")).digest())
        return Fernet(derived)


def reencrypt_database(db_path: str, old_key: str, new_key: str) -> dict:
    old_fernet = fernet_from_secret(old_key)
    new_fernet = Fernet(new_key.encode("utf-8"))
    stats = {
        "scanned": 0,
        "migrated": 0,
        "already_new": 0,
        "plaintext_encrypted": 0,
        "empty": 0,
    }
    conn = sqlite3.connect(db_path, timeout=30, isolation_level=None)
    conn.execute("PRAGMA busy_timeout=30000")
    try:
        conn.execute("BEGIN IMMEDIATE")
        for table, column in TARGETS:
            rows = conn.execute(
                f"SELECT id, {column} FROM {table} WHERE {column} IS NOT NULL AND {column} != ''"
            ).fetchall()
            for row_id, value in rows:
                stats["scanned"] += 1
                if not isinstance(value, str) or not value:
                    stats["empty"] += 1
                    continue
                plaintext = None
                try:
                    plaintext = old_fernet.decrypt(value.encode("utf-8")).decode("utf-8")
                except InvalidToken:
                    if value.startswith("gAAAAA"):
                        try:
                            new_fernet.decrypt(value.encode("utf-8"))
                            stats["already_new"] += 1
                            continue
                        except InvalidToken as exc:
                            raise RuntimeError(f"{table}.{column} id={row_id}: undecryptable value") from exc
                    plaintext = value
                    stats["plaintext_encrypted"] += 1
                new_value = new_fernet.encrypt(plaintext.encode("utf-8")).decode("utf-8")
                conn.execute(f"UPDATE {table} SET {column} = ? WHERE id = ?", (new_value, row_id))
                stats["migrated"] += 1

        for table, column in TARGETS:
            rows = conn.execute(
                f"SELECT id, {column} FROM {table} WHERE {column} IS NOT NULL AND {column} != ''"
            ).fetchall()
            for row_id, value in rows:
                try:
                    new_fernet.decrypt(value.encode("utf-8"))
                except InvalidToken as exc:
                    raise RuntimeError(f"verification failed for {table}.{column} id={row_id}") from exc
        conn.execute("COMMIT")
    except Exception:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()
    return stats


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--db",
        default=os.getenv("DB_PATH", "/app/data/app.db"),
        help="Path to SQLite database",
    )
    args = parser.parse_args()
    old_key = os.getenv("OLD_NOTES_KEY")
    new_key = os.getenv("NOTES_ENCRYPTION_KEY")
    if not old_key or not new_key:
        print("OLD_NOTES_KEY and NOTES_ENCRYPTION_KEY env vars are required", file=sys.stderr)
        return 2
    stats = reencrypt_database(args.db, old_key, new_key)
    print(json.dumps(stats, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
