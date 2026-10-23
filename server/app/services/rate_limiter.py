from fastapi import Request, HTTPException, status
from app.services.inbox_buffer import inbox_buffer

def rate_limit(max_requests: int, window_sec: int, key_prefix: str = ""):
    """
    FastAPI dependency для ограничения частоты запросов по IP клиента.
    Например: rate_limit(5, 60, "auth") -> 5 запросов в минуту.
    """
    async def dependency(request: Request):
        # Определение IP клиента с поддержкой X-Forwarded-For и X-Real-IP от Nginx
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            client_ip = forwarded.split(",")[0].strip()
        else:
            client_ip = request.headers.get("x-real-ip") or (request.client.host if request.client else "unknown")

        key = f"{key_prefix}:{client_ip}"
        allowed, val = inbox_buffer.check_rate_limit(key, max_requests, window_sec)
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Слишком много запросов. Пожалуйста, повторите попытку через {val} сек.",
                headers={"Retry-After": str(val)}
            )
        return True
    return dependency

def check_user_rate_limit(user_id: int, max_requests: int, window_sec: int, key_prefix: str = ""):
    """
    Проверка лимита частоты запросов для авторизованного пользователя.
    Например: check_user_rate_limit(user_id, 10, 3600, "ai_chef") -> 10 запросов в час.
    """
    key = f"{key_prefix}:user:{user_id}"
    allowed, val = inbox_buffer.check_rate_limit(key, max_requests, window_sec)
    if not allowed:
        mins = max(1, int(val // 60))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Превышен лимит вызовов нейросети ({max_requests} запросов в час). Попробуйте через {mins} мин.",
            headers={"Retry-After": str(val)}
        )
    return True
