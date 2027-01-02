import os
import base64
import hashlib
from typing import Optional
from cryptography.fernet import Fernet

# Ключ шифрования заметок: из NOTES_ENCRYPTION_KEY либо детерминированный из JWT_SECRET.
# В production без ключа сервис не стартует (никаких dev-фолбэков).
_IS_PRODUCTION = os.getenv("ENV", "development").lower() in ("prod", "production")
_raw_key = os.getenv("NOTES_ENCRYPTION_KEY") or os.getenv("JWT_SECRET")
if not _raw_key:
    if _IS_PRODUCTION:
        raise RuntimeError("CRITICAL SECURITY ERROR: NOTES_ENCRYPTION_KEY or JWT_SECRET must be set in production!")
    _raw_key = "duda-dev-fallback-key-strictly-for-local-testing"

try:
    _fernet = Fernet(_raw_key.encode("utf-8") if isinstance(_raw_key, str) else _raw_key)
except Exception:
    derived = base64.urlsafe_b64encode(hashlib.sha256(_raw_key.encode("utf-8")).digest())
    _fernet = Fernet(derived)

def is_encrypted(text: Optional[str]) -> bool:
    """
    Проверяет, зашифрован ли текст ключом Fernet.
    """
    if not text or not isinstance(text, str):
        return False
    if text.startswith("gAAAAA"):
        try:
            _fernet.decrypt(text.encode("utf-8"))
            return True
        except Exception:
            return False
    return False

def encrypt_text(text: Optional[str]) -> Optional[str]:
    """
    Шифрует строку с использованием AES-128-CBC + HMAC-SHA256 (Fernet).
    Если текст уже зашифрован или пуст — возвращает его без изменений.
    """
    if text is None:
        return None
    if not isinstance(text, str) or not text:
        return text

    # Не шифруем повторно, если это уже валидный токен Fernet
    if is_encrypted(text):
        return text

    return _fernet.encrypt(text.encode("utf-8")).decode("utf-8")

def decrypt_text(text: Optional[str]) -> Optional[str]:
    """
    Расшифровывает строку. Если строка не является ciphertext (например, старая
    незашифрованная запись из базы данных), безопасно возвращает исходный текст.
    """
    if text is None:
        return None
    if not isinstance(text, str) or not text:
        return text

    if text.startswith("gAAAAA"):
        try:
            return _fernet.decrypt(text.encode("utf-8")).decode("utf-8")
        except Exception:
            return text

    return text
