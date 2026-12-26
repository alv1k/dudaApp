import logging
import os
import sys
import unittest

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE_DIR)

from app.security_logging import TokenRedactionFilter, install_token_redaction


class TestTokenRedaction(unittest.TestCase):
    def test_redacts_tuple_args(self):
        record = logging.LogRecord(
            "uvicorn.access", logging.INFO, __file__, 1,
            "%s",
            ('172.24.0.1 - "GET /api/inbox/ws?token=secret.jwt.sig&x=1 HTTP/1.1" 403',),
            None,
        )
        TokenRedactionFilter().filter(record)
        message = logging.Formatter("%(message)s").format(record)
        self.assertNotIn("secret.jwt.sig", message)
        self.assertIn("token=***", message)
        self.assertIn("403", message)

    def test_redacts_dict_args_and_message(self):
        record = logging.LogRecord(
            "uvicorn.error", logging.INFO, __file__, 1,
            "WebSocket /api/inbox/ws?token=secret-msg",
            None,
            None,
        )
        record.args = {"path": "/api/inbox/ws?token=secret-arg"}
        TokenRedactionFilter().filter(record)
        self.assertNotIn("secret-msg", str(record.msg))
        self.assertNotIn("secret-arg", str(record.args))

    def test_install_is_idempotent(self):
        install_token_redaction()
        install_token_redaction()
        for name in ("uvicorn.access", "uvicorn.error", "uvicorn"):
            filters = [f for f in logging.getLogger(name).filters if isinstance(f, TokenRedactionFilter)]
            self.assertEqual(len(filters), 1, name)


if __name__ == "__main__":
    unittest.main()
