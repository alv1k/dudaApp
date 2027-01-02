import uuid
import asyncio
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks, status
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.database import get_db
from app.models.entities import PantryItem, ShoppingItem, User
from app.auth import get_current_user
from app.services.rate_limiter import check_user_rate_limit
from app.schemas.dto import (
    PantryItemCreate,
    PantryItemUpdate,
    PantryItemAdjust,
    PantryItemResponse,
    AIChefRequest,
    AIChefResponse,
    AIChefTaskStatusResponse,
)
from app.services.ai_chef import (
    generate_chef_advice,
    compute_pantry_hash,
    get_cached_chef_advice,
    get_task_state,
    run_chef_generation_task,
    schedule_pregenerate_chef_advice,
    active_hash_tasks,
    chef_task_key,
)

router = APIRouter(prefix="/pantry", tags=["Pantry"])

def enrich_pantry_item(item: PantryItem) -> PantryItemResponse:
    res = PantryItemResponse.model_validate(item)
    if item.quantity is None:
        res.is_low = False
    else:
        threshold = item.min_threshold if item.min_threshold is not None else 1.0
        res.is_low = item.quantity > 0 and item.quantity <= threshold
    return res

def schedule_pantry_pregeneration(background_tasks: BackgroundTasks, db: Session, user_id: int):
    """Запускает упреждающую генерацию рецептов шефа в фоне при любых изменениях в кладовой пользователя."""
    try:
        current_items = db.query(PantryItem).filter(
            PantryItem.user_id == user_id,
            PantryItem.deleted_at.is_(None),
        ).all()
        # Преобразуем в простые словари, чтобы не зависеть от сессии SQLAlchemy в фоне
        serialized_items = [
            {"name": it.name, "category": it.category, "quantity": it.quantity, "unit": it.unit}
            for it in current_items
        ]
        background_tasks.add_task(schedule_pregenerate_chef_advice, user_id, serialized_items)
    except Exception as e:
        print(f"[PREGEN] Failed to schedule pregeneration: {e}")

@router.get("", response_model=List[PantryItemResponse])
def get_pantry_items(
    category: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(PantryItem).filter(
        PantryItem.user_id == current_user.id,
        PantryItem.deleted_at.is_(None),
    )
    if category:
        query = query.filter(PantryItem.category == category)
    items = query.order_by(PantryItem.category, PantryItem.name).all()

    # Защитная дедупликация по нормализованному названию
    unique_items = []
    seen = set()
    for it in items:
        norm_key = (it.name or "").strip().lower()
        if norm_key in seen:
            continue
        seen.add(norm_key)
        unique_items.append(it)
    return [enrich_pantry_item(it) for it in unique_items]

@router.post("", response_model=PantryItemResponse)
def create_pantry_item(
    payload: PantryItemCreate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    clean_name = payload.name.strip().lower()
    existing = db.query(PantryItem).filter(
        PantryItem.user_id == current_user.id,
        PantryItem.deleted_at.is_(None),
        func.lower(PantryItem.name) == clean_name
    ).first()

    if existing:
        if payload.quantity is not None:
            existing.quantity = (existing.quantity or 0) + payload.quantity
        if payload.unit:
            existing.unit = payload.unit
        if payload.category:
            existing.category = payload.category
        if payload.min_threshold is not None:
            existing.min_threshold = payload.min_threshold
        db.commit()
        db.refresh(existing)
        schedule_pantry_pregeneration(background_tasks, db, current_user.id)
        return enrich_pantry_item(existing)

    data = payload.model_dump()
    data["user_id"] = current_user.id
    data["name"] = payload.name.strip()
    item = PantryItem(**data)
    db.add(item)
    db.commit()
    db.refresh(item)

    schedule_pantry_pregeneration(background_tasks, db, current_user.id)
    return enrich_pantry_item(item)

@router.post("/ai-suggest", response_model=AIChefResponse)
async def get_ai_chef_suggestions(
    payload: Optional[AIChefRequest] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if payload and payload.items is not None and len(payload.items) > 0:
        items = payload.items
    else:
        items = db.query(PantryItem).filter(
            PantryItem.user_id == current_user.id,
            PantryItem.deleted_at.is_(None),
        ).all()

    p_hash = compute_pantry_hash(items)

    # 1. Проверяем готовый кэш в SQLite/RAM по хэшу кладовой
    cached = get_cached_chef_advice(p_hash, db, current_user.id)
    if cached:
        cached.status = "ready"
        cached.progress = 100
        return cached

    # 2. Если уже выполняется задача для этого хэша кладовой
    hash_key = chef_task_key(current_user.id, p_hash)
    if hash_key in active_hash_tasks:
        existing_task_id = active_hash_tasks[hash_key]
        task_info = get_task_state(existing_task_id)
        if task_info:
            if task_info["status"] == "ready" and task_info.get("result"):
                return task_info["result"]
            return AIChefResponse(
                chef_greeting="Шеф-повар подбирает рецепты под ваши запасы...",
                ideas=[],
                is_fallback=False,
                task_id=existing_task_id,
                status=task_info["status"],
                stage=task_info.get("stage", "Обработка..."),
                progress=task_info.get("progress", 30)
            )

    # 3. Ограничение частоты новых генераций нейросети: 10 в час на пользователя
    # (ответы из кэша и уже запущенные задачи квоту не расходуют)
    check_user_rate_limit(current_user.id, max_requests=10, window_sec=3600, key_prefix="ai_chef")

    # 4. Создаем новую асинхронную задачу в оперативной памяти
    task_id = str(uuid.uuid4())
    active_hash_tasks[hash_key] = task_id
    asyncio.create_task(run_chef_generation_task(task_id, items, p_hash, current_user.id))

    return AIChefResponse(
        chef_greeting="Шеф-повар уже составляет для вас персональное меню...",
        ideas=[],
        is_fallback=False,
        task_id=task_id,
        status="processing",
        stage="Анализ запасов вашей кладовой...",
        progress=20
    )

@router.get("/ai-suggest/status", response_model=AIChefTaskStatusResponse)
def get_ai_chef_task_status(
    task_id: str,
    current_user: User = Depends(get_current_user)
):
    task_info = get_task_state(task_id)
    if not task_info:
        raise HTTPException(status_code=404, detail="Задача не найдена или срок ее действия истек")

    # Проверяем, что задача принадлежит текущему пользователю
    if task_info.get("user_id") != current_user.id:
        raise HTTPException(status_code=403, detail="Доступ к чужой задаче запрещен")

    return AIChefTaskStatusResponse(
        task_id=task_info["task_id"],
        status=task_info["status"],
        stage=task_info["stage"],
        progress=task_info["progress"],
        result=task_info.get("result"),
        error=task_info.get("error")
    )

@router.patch("/{item_id}", response_model=PantryItemResponse)
def update_pantry_item(
    item_id: int,
    payload: PantryItemUpdate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    item = db.query(PantryItem).filter(
        PantryItem.id == item_id,
        PantryItem.user_id == current_user.id,
        PantryItem.deleted_at.is_(None),
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Продукт не найден")

    data = payload.model_dump(exclude_unset=True)
    for key, value in data.items():
        setattr(item, key, value)

    db.commit()
    db.refresh(item)

    schedule_pantry_pregeneration(background_tasks, db, current_user.id)
    return enrich_pantry_item(item)

@router.post("/{item_id}/adjust", response_model=PantryItemResponse)
def adjust_pantry_quantity(
    item_id: int,
    payload: PantryItemAdjust,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    item = db.query(PantryItem).filter(
        PantryItem.id == item_id,
        PantryItem.user_id == current_user.id,
        PantryItem.deleted_at.is_(None),
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Продукт не найден")

    current_qty = item.quantity if item.quantity is not None else 0.0
    item.quantity = max(0.0, round(current_qty + payload.delta, 2))

    # Если количество упало ниже или равно минимальному порогу, создаем рекомендацию в список покупок
    threshold = item.min_threshold if item.min_threshold is not None else 1.0
    if item.quantity > 0 and item.quantity <= threshold:
        existing_shopping = db.query(ShoppingItem).filter(
            ShoppingItem.user_id == current_user.id,
            ShoppingItem.deleted_at.is_(None),
            ShoppingItem.name == item.name,
            ShoppingItem.is_bought == False
        ).first()

        if not existing_shopping:
            new_shop = ShoppingItem(
                user_id=current_user.id,
                name=item.name,
                quantity=1.0,
                unit=item.unit,
                category=item.category,
                from_pantry=True,
            )
            db.add(new_shop)

    db.commit()
    db.refresh(item)

    schedule_pantry_pregeneration(background_tasks, db, current_user.id)
    return enrich_pantry_item(item)

@router.delete("/{item_id}")
def delete_pantry_item(
    item_id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    item = db.query(PantryItem).filter(
        PantryItem.id == item_id,
        PantryItem.user_id == current_user.id,
        PantryItem.deleted_at.is_(None),
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Продукт не найден")
    item.deleted_at = datetime.utcnow()
    db.commit()

    schedule_pantry_pregeneration(background_tasks, db, current_user.id)
    return {"status": "deleted"}
