import os
import sys
import time
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models.entities import User
from app.routers import auth as auth_router
from app.schemas.auth_dto import UserLogin, UserRegister
from app.services.inbox_buffer import inbox_buffer


class TestAuthNorm(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(bind=self.engine)
        Session = sessionmaker(bind=self.engine)
        self.db = Session()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()
        inbox_buffer.delete("ratelimit:auth_login_acct:newuser")
        inbox_buffer.delete("ratelimit:auth_login_acct:lockuser")

    def test_register_normalizes_username_to_lowercase(self):
        resp = auth_router.register(
            UserRegister(username="NewUser", password="password123"),
            db=self.db,
            _limiter=True,
        )
        self.assertEqual(resp.user.username, "newuser")

        duplicate = UserRegister(username="NEWUSER", password="password123")
        with self.assertRaises(HTTPException) as ctx:
            auth_router.register(duplicate, db=self.db, _limiter=True)
        self.assertEqual(ctx.exception.status_code, 400)

    def test_register_password_policy_and_username_pattern(self):
        with self.assertRaises(ValidationError):
            UserRegister(username="validuser", password="short")
        with self.assertRaises(ValidationError):
            UserRegister(username="bad user!", password="password123")

    def test_login_is_case_insensitive(self):
        auth_router.register(
            UserRegister(username="newuser", password="password123"),
            db=self.db,
            _limiter=True,
        )
        resp = auth_router.login(
            UserLogin(username="NewUser", password="password123"),
            db=self.db,
            _limiter=True,
        )
        self.assertEqual(resp.user.username, "newuser")
        self.assertTrue(resp.access_token)

    def test_login_account_rate_limit(self):
        auth_router.register(
            UserRegister(username="lockuser", password="password123"),
            db=self.db,
            _limiter=True,
        )
        now = time.time()
        inbox_buffer.set("ratelimit:auth_login_acct:lockuser", [now] * 10, ttl_sec=300)
        with self.assertRaises(HTTPException) as ctx:
            auth_router.login(
                UserLogin(username="lockuser", password="password123"),
                db=self.db,
                _limiter=True,
            )
        self.assertEqual(ctx.exception.status_code, 429)


if __name__ == "__main__":
    unittest.main()
