import uuid
import asyncio
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.entities import PantryItem, ShoppingItem, User
from app.auth import get_optional_current_user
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
    trigger_pregenerate_chef_advice,
    active_hash_tasks,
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

def schedule_pantry_pregeneration(background_tasks: BackgroundTasks, db: Session, user_id: Optional[int]):
    """Запускает упреждающую генерацию рецептов шефа в фоне при любых изменениях в кладовой."""
    try:
        query = db.query(PantryItem)
        if user_id:
            query = query.filter(PantryItem.user_id == user_id)
        else:
            query = query.filter(PantryItem.user_id.is_(None))
        current_items = query.all()
        # Преобразуем в простые словари, чтобы не зависеть от сессии SQLAlchemy в фоне
        serialized_items = [
            {"name": it.name, "category": it.category, "quantity": it.quantity, "unit": it.unit}
            for it in current_items
        ]
        background_tasks.add_task(trigger_pregenerate_chef_advice, user_id, serialized_items)
    except Exception as e:
        print(f"[PREGEN] Failed to schedule pregeneration: {e}")

@router.get("", response_model=List[PantryItemResponse])
def get_pantry_items(
    category: Optional[str] = None,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(PantryItem)
    if current_user:
        query = query.filter(PantryItem.user_id == current_user.id)
    else:
        query = query.filter(PantryItem.user_id.is_(None))

    if category:
        query = query.filter(PantryItem.category == category)
    items = query.order_by(PantryItem.category, PantryItem.name).all()
    return [enrich_pantry_item(it) for it in items]

@router.post("", response_model=PantryItemResponse)
def create_pantry_item(
    payload: PantryItemCreate,
    background_tasks: BackgroundTasks,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    user_id = current_user.id if current_user else None
    data = payload.model_dump()
    data["user_id"] = user_id
    item = PantryItem(**data)
    db.add(item)
    db.commit()
    db.refresh(item)

    schedule_pantry_pregeneration(background_tasks, db, user_id)
    return enrich_pantry_item(item)

@router.post("/ai-suggest", response_model=AIChefResponse)
async def get_ai_chef_suggestions(
    payload: Optional[AIChefRequest] = None,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    user_id = current_user.id if current_user else None
    if payload and payload.items is not None and len(payload.items) > 0:
        items = payload.items
    else:
        query = db.query(PantryItem)
        if current_user:
            query = query.filter(PantryItem.user_id == current_user.id)
        else:
            query = query.filter(PantryItem.user_id.is_(None))
        items = query.all()

    p_hash = compute_pantry_hash(items)

    # 1. Проверяем готовый кэш в SQLite по хэшу кладовой
    cached = get_cached_chef_advice(p_hash, db, user_id)
    if cached:
        cached.status = "ready"
        cached.progress = 100
        return cached

    # 2. Если уже выполняется задача для этого хэша кладовой
    if p_hash in active_hash_tasks:
        existing_task_id = active_hash_tasks[p_hash]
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

    # 3. Создаем новую асинхронную задачу в оперативной памяти
    task_id = str(uuid.uuid4())
    active_hash_tasks[p_hash] = task_id
    asyncio.create_task(run_chef_generation_task(task_id, items, p_hash, user_id))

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
def get_ai_chef_task_status(task_id: str):
    task_info = get_task_state(task_id)
    if not task_info:
        raise HTTPException(status_code=404, detail="Task not found or expired")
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
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(PantryItem).filter(PantryItem.id == item_id)
    user_id = current_user.id if current_user else None
    if user_id:
        query = query.filter(PantryItem.user_id == user_id)
    else:
        query = query.filter(PantryItem.user_id.is_(None))

    item = query.first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    data = payload.model_dump(exclude_unset=True)
    for key, value in data.items():
        setattr(item, key, value)

    db.commit()
    db.refresh(item)

    schedule_pantry_pregeneration(background_tasks, db, user_id)
    return enrich_pantry_item(item)

@router.post("/{item_id}/adjust", response_model=PantryItemResponse)
def adjust_pantry_quantity(
    item_id: int,
    payload: PantryItemAdjust,
    background_tasks: BackgroundTasks,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(PantryItem).filter(PantryItem.id == item_id)
    user_id = current_user.id if current_user else None
    if user_id:
        query = query.filter(PantryItem.user_id == user_id)
    else:
        query = query.filter(PantryItem.user_id.is_(None))

    item = query.first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    current_qty = item.quantity if item.quantity is not None else 0.0
    item.quantity = max(0.0, round(current_qty + payload.delta, 2))
    
    # Если количество упало ниже или равно минимальному порогу, создаем рекомендацию в список покупок
    threshold = item.min_threshold if item.min_threshold is not None else 1.0
    if item.quantity > 0 and item.quantity <= threshold:
        shop_query = db.query(ShoppingItem).filter(
            ShoppingItem.name == item.name, ShoppingItem.is_bought == False
        )
        if user_id:
            shop_query = shop_query.filter(ShoppingItem.user_id == user_id)
        else:
            shop_query = shop_query.filter(ShoppingItem.user_id.is_(None))

        existing_shopping = shop_query.first()
        if not existing_shopping:
            new_shop = ShoppingItem(
                user_id=user_id,
                name=item.name,
                quantity=1.0,
                unit=item.unit,
                category=item.category,
                from_pantry=True,
            )
            db.add(new_shop)

    db.commit()
    db.refresh(item)

    schedule_pantry_pregeneration(background_tasks, db, user_id)
    return enrich_pantry_item(item)

@router.delete("/{item_id}")
def delete_pantry_item(
    item_id: int,
    background_tasks: BackgroundTasks,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(PantryItem).filter(PantryItem.id == item_id)
    user_id = current_user.id if current_user else None
    if user_id:
        query = query.filter(PantryItem.user_id == user_id)
    else:
        query = query.filter(PantryItem.user_id.is_(None))

    item = query.first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    db.delete(item)
    db.commit()

    schedule_pantry_pregeneration(background_tasks, db, user_id)
    return {"status": "deleted"}
