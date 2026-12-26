import logging
import re

_TOKEN_RE = re.compile(r"(token=)[^&\s\"']+")


def _redact(value):
    if isinstance(value, str):
        return _TOKEN_RE.sub(r"\1***", value)
    return value


class TokenRedactionFilter(logging.Filter):
    def filter(self, record):
        if isinstance(record.msg, str):
            record.msg = _redact(record.msg)
        if isinstance(record.args, tuple):
            record.args = tuple(_redact(arg) for arg in record.args)
        elif isinstance(record.args, dict):
            record.args = {key: _redact(value) for key, value in record.args.items()}
        return True


def install_token_redaction():
    for name in ("uvicorn.access", "uvicorn.error", "uvicorn"):
        logger = logging.getLogger(name)
        if not any(isinstance(existing, TokenRedactionFilter) for existing in logger.filters):
            logger.addFilter(TokenRedactionFilter())
