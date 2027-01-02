from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.entities import User, InboxItem, Task, PantryItem, ShoppingItem, Recipe, UserSettings
from app.schemas.auth_dto import UserRegister, UserLogin, UserResponse, TokenResponse, SyncDataRequest, SyncDataResponse
from app.schemas.dto import NotificationSettingsDTO
from app.auth import hash_password, verify_password, create_access_token, get_current_user
from app.services.rate_limiter import rate_limit
from app.services.inbox_buffer import inbox_buffer

router = APIRouter(prefix="/auth", tags=["Auth"])

@router.post("/register", response_model=TokenResponse)
def register(
    payload: UserRegister,
    db: Session = Depends(get_db),
    _limiter: bool = Depends(rate_limit(max_requests=5, window_sec=60, key_prefix="auth_register"))
):
    clean_username = payload.username.strip().lower()
    if len(clean_username) < 3:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Имя пользователя должно содержать не менее 3 символов"
        )
    if len(payload.password) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Пароль должен содержать не менее 8 символов"
        )

    existing = db.query(User).filter(func.lower(User.username) == clean_username).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Пользователь с таким логином уже существует"
        )

    hashed = hash_password(payload.password)
    user = User(username=clean_username, hashed_password=hashed)
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(data={"sub": user.username, "user_id": user.id})
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=user
    )

@router.post("/login", response_model=TokenResponse)
def login(
    payload: UserLogin,
    db: Session = Depends(get_db),
    _limiter: bool = Depends(rate_limit(max_requests=5, window_sec=60, key_prefix="auth_login"))
):
    clean_username = payload.username.strip().lower()
    # Дополнительный лимит по аккаунту (защита от распределённого брутфорса с разных IP)
    allowed, retry_after = inbox_buffer.check_rate_limit(f"auth_login_acct:{clean_username}", 10, 300)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Слишком много попыток входа. Повторите через {retry_after} сек.",
            headers={"Retry-After": str(retry_after)}
        )

    user = db.query(User).filter(func.lower(User.username) == clean_username).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Неверный логин или пароль"
        )

    token = create_access_token(data={"sub": user.username, "user_id": user.id})
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=user
    )

@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user

@router.post("/sync", response_model=SyncDataResponse)
def sync_guest_data(
    payload: SyncDataRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    inbox_count = 0
    tasks_count = 0
    pantry_count = 0
    shopping_count = 0
    favorites_count = 0

    # 1. Синхронизация входящих
    user_inbox = db.query(InboxItem).filter(
        InboxItem.user_id == current_user.id,
        InboxItem.is_processed == False
    ).all()
    existing_inbox_texts = {item.raw_text.strip() for item in user_inbox if item.raw_text}

    for item in payload.inbox_items:
        clean_text = item.raw_text.strip()
        if clean_text in existing_inbox_texts:
            continue
        new_inbox = InboxItem(
            user_id=current_user.id,
            raw_text=clean_text,
            source=item.source or "text"
        )
        db.add(new_inbox)
        existing_inbox_texts.add(clean_text)
        inbox_count += 1

    # 2. Синхронизация задач
    user_tasks = db.query(Task).filter(Task.user_id == current_user.id).all()
    existing_tasks_keys = {
        (t.title.strip(), bool(t.is_completed or t.done))
        for t in user_tasks if t.title
    }

    for task in payload.tasks:
        clean_title = task.title.strip()
        is_done = getattr(task, "done", None)
        if is_done is None:
            is_done = task.is_completed or False
        task_key = (clean_title, bool(is_done))
        if task_key in existing_tasks_keys:
            continue
        is_removed = getattr(task, "removed", None) or False
        new_task = Task(
            user_id=current_user.id,
            title=clean_title,
            description=task.description,
            timeframe=task.timeframe or "today",
            due_date=task.due_date,
            is_completed=is_done,
            done=is_done,
            removed=is_removed,
            category=task.category
        )
        db.add(new_task)
        existing_tasks_keys.add(task_key)
        tasks_count += 1

    # 3. Синхронизация кладовой
    for p in payload.pantry_items:
        clean_name = p.name.strip().lower()
        existing = db.query(PantryItem).filter(
            PantryItem.user_id == current_user.id,
            PantryItem.name.ilike(clean_name)
        ).first()
        if existing:
            existing.quantity = max(existing.quantity, p.quantity)
        else:
            new_pantry = PantryItem(
                user_id=current_user.id,
                name=p.name.strip(),
                category=p.category,
                quantity=p.quantity,
                unit=p.unit,
                min_threshold=p.min_threshold
            )
            db.add(new_pantry)
            pantry_count += 1

    # 4. Синхронизация списка покупок
    for s in payload.shopping_items:
        clean_name = s.name.strip().lower()
        existing = db.query(ShoppingItem).filter(
            ShoppingItem.user_id == current_user.id,
            ShoppingItem.name.ilike(clean_name),
            ShoppingItem.is_bought == s.is_bought
        ).first()
        if not existing:
            new_shopping = ShoppingItem(
                user_id=current_user.id,
                name=s.name.strip(),
                quantity=s.quantity,
                unit=s.unit,
                is_bought=s.is_bought,
                category=s.category or "Разное",
                from_pantry=s.from_pantry
            )
            db.add(new_shopping)
            shopping_count += 1

    # 5. Синхронизация избранных рецептов
    for r_id in payload.favorite_recipe_ids:
        recipe = db.query(Recipe).filter(
            Recipe.id == r_id,
            Recipe.user_id == current_user.id,
            Recipe.deleted_at.is_(None),
        ).first()
        if recipe:
            recipe.is_favorite = True
            favorites_count += 1

    db.commit()

    return SyncDataResponse(
        synced_inbox_count=inbox_count,
        synced_tasks_count=tasks_count,
        synced_pantry_count=pantry_count,
        synced_shopping_count=shopping_count,
        synced_favorites_count=favorites_count
    )

@router.get("/settings", response_model=NotificationSettingsDTO)
def get_user_settings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    settings = db.query(UserSettings).filter(UserSettings.user_id == current_user.id).first()
    if not settings:
        return NotificationSettingsDTO()
    return NotificationSettingsDTO(
        pantry_enabled=settings.pantry_enabled,
        pantry_frequency=settings.pantry_frequency or "weekly",
        tasks_enabled=settings.tasks_enabled,
        tasks_time=settings.tasks_time or "09:00",
    )

@router.post("/settings", response_model=NotificationSettingsDTO)
def update_user_settings(
    payload: NotificationSettingsDTO,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    settings = db.query(UserSettings).filter(UserSettings.user_id == current_user.id).first()
    if not settings:
        settings = UserSettings(
            user_id=current_user.id,
            pantry_enabled=payload.pantry_enabled,
            pantry_frequency=payload.pantry_frequency,
            tasks_enabled=payload.tasks_enabled,
            tasks_time=payload.tasks_time,
        )
        db.add(settings)
    else:
        settings.pantry_enabled = payload.pantry_enabled
        settings.pantry_frequency = payload.pantry_frequency
        settings.tasks_enabled = payload.tasks_enabled
        settings.tasks_time = payload.tasks_time
    db.commit()
    db.refresh(settings)
    return NotificationSettingsDTO(
        pantry_enabled=settings.pantry_enabled,
        pantry_frequency=settings.pantry_frequency,
        tasks_enabled=settings.tasks_enabled,
        tasks_time=settings.tasks_time,
    )

