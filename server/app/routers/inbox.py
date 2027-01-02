from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from app.database import get_db
from app.models.entities import InboxItem, Task, PantryItem, ShoppingItem, Recipe, User
from app.auth import get_current_user, SECRET_KEY, ALGORITHM
from app.services.inbox_buffer import inbox_buffer
import jwt
from app.schemas.dto import (
    InboxItemCreate,
    InboxItemUpdate,
    InboxItemResponse,
    InboxItemConvert,
)

router = APIRouter(prefix="/inbox", tags=["Inbox"])

async def _reject_websocket(websocket: WebSocket) -> None:
    await websocket.accept()
    await websocket.close(code=status.WS_1008_POLICY_VIOLATION)

@router.websocket("/ws")
async def inbox_websocket(
    websocket: WebSocket,
    token: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """
    WebSocket-канал для real-time синхронизации буфера входящих.
    Требует валидный Bearer token в query-параметрах.
    """
    if not token:
        await _reject_websocket(websocket)
        return

    user_id = None
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username = payload.get("sub")
        if username:
            user = db.query(User).filter(func.lower(User.username) == username.strip().lower()).first()
            if user:
                user_id = user.id
    except Exception:
        await _reject_websocket(websocket)
        return

    if not user_id:
        await _reject_websocket(websocket)
        return

    await inbox_buffer.connect(websocket, user_id)
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        inbox_buffer.disconnect(websocket, user_id)

@router.get("", response_model=List[InboxItemResponse])
def get_inbox_items(
    only_pending: bool = True,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(InboxItem).filter(
        InboxItem.user_id == current_user.id,
        InboxItem.deleted_at.is_(None),
    )
    if only_pending:
        query = query.filter(InboxItem.is_processed == False)
    return query.order_by(InboxItem.created_at.desc()).all()

@router.post("", response_model=InboxItemResponse)
async def create_inbox_item(
    payload: InboxItemCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    user_id = current_user.id

    # 1. Быстрая проверка дубликатов в RAM
    if inbox_buffer.is_duplicate(user_id, payload.raw_text, payload.source):
        recent_items = db.query(InboxItem).filter(
            InboxItem.user_id == user_id,
            InboxItem.deleted_at.is_(None),
            InboxItem.source == payload.source,
            InboxItem.is_processed == False
        ).order_by(InboxItem.created_at.desc()).limit(10).all()
        for recent in recent_items:
            if recent.raw_text == payload.raw_text:
                return recent

    # 2. Запись в БД
    item = InboxItem(
        user_id=user_id,
        raw_text=payload.raw_text,
        source=payload.source
    )
    db.add(item)
    db.commit()
    db.refresh(item)

    # 3. Сохранение в RAM и real-time broadcast
    inbox_buffer.record_entry(user_id, payload.raw_text, payload.source)
    item_dict = {
        "id": item.id,
        "raw_text": item.raw_text,
        "source": item.source,
        "is_processed": item.is_processed,
        "created_at": item.created_at.isoformat() if item.created_at else None,
    }
    await inbox_buffer.broadcast_event(user_id, "INBOX_ITEM_CREATED", item_dict)

    return item

@router.patch("/{item_id}", response_model=InboxItemResponse)
async def update_inbox_item(
    item_id: int,
    payload: InboxItemUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    item = db.query(InboxItem).filter(
        InboxItem.id == item_id,
        InboxItem.user_id == current_user.id,
        InboxItem.deleted_at.is_(None),
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Заметка не найдена")

    if payload.raw_text is not None:
        clean_text = payload.raw_text.strip()
        if not clean_text:
            raise HTTPException(status_code=400, detail="Текст записи не может быть пустым")
        item.raw_text = clean_text

    if payload.is_processed is not None:
        item.is_processed = payload.is_processed

    db.commit()
    db.refresh(item)

    item_dict = {
        "id": item.id,
        "raw_text": item.raw_text,
        "source": item.source,
        "is_processed": item.is_processed,
        "created_at": item.created_at.isoformat() if item.created_at else None,
    }
    await inbox_buffer.broadcast_event(current_user.id, "INBOX_ITEM_UPDATED", item_dict)
    return item

@router.delete("/{item_id}")
async def delete_inbox_item(
    item_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    item = db.query(InboxItem).filter(
        InboxItem.id == item_id,
        InboxItem.user_id == current_user.id,
        InboxItem.deleted_at.is_(None),
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Заметка не найдена")

    item.deleted_at = datetime.utcnow()
    db.commit()

    await inbox_buffer.broadcast_event(current_user.id, "INBOX_ITEM_DELETED", {"id": item_id})
    return {"status": "deleted"}

@router.post("/{item_id}/convert")
async def convert_inbox_item(
    item_id: int,
    payload: InboxItemConvert,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    item = db.query(InboxItem).filter(
        InboxItem.id == item_id,
        InboxItem.user_id == current_user.id,
        InboxItem.deleted_at.is_(None),
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Заметка не найдена")

    target_title = payload.title or item.raw_text
    user_id = current_user.id

    if payload.target_type == "task":
        new_task = Task(
            user_id=user_id,
            title=target_title,
            timeframe=payload.timeframe or "today",
            is_completed=False,
            done=False,
            removed=False,
        )
        db.add(new_task)
    elif payload.target_type == "pantry":
        clean_name = target_title.strip().lower()
        existing = db.query(PantryItem).filter(
            PantryItem.user_id == user_id,
            PantryItem.deleted_at.is_(None),
            func.lower(PantryItem.name) == clean_name
        ).first()
        if existing:
            existing.quantity = (existing.quantity or 0) + (payload.quantity or 1.0)
        else:
            new_pantry = PantryItem(
                user_id=user_id,
                name=target_title.strip(),
                category=payload.category or "other",
                quantity=payload.quantity or 1.0,
                unit=payload.unit or "шт",
            )
            db.add(new_pantry)
    elif payload.target_type == "shopping":
        new_shopping = ShoppingItem(
            user_id=user_id,
            name=target_title,
            quantity=payload.quantity or 1.0,
            unit=payload.unit or "шт",
            is_bought=False,
        )
        db.add(new_shopping)
    elif payload.target_type == "recipe":
        clean_title = target_title.strip()
        if not clean_title:
            raise HTTPException(status_code=400, detail="Название рецепта не может быть пустым")

        existing = db.query(Recipe).filter(
            Recipe.user_id == user_id,
            Recipe.deleted_at.is_(None),
            func.lower(Recipe.title) == clean_title.lower()
        ).first()
        if existing:
            raise HTTPException(
                status_code=400,
                detail=f"Рецепт с названием «{clean_title}» уже существует"
            )

        new_recipe = Recipe(
            user_id=user_id,
            title=clean_title,
            description=f"Создано из буфера: {item.raw_text}",
        )
        db.add(new_recipe)
    else:
        raise HTTPException(status_code=400, detail="Неверный target_type")

    item.is_processed = True
    db.commit()

    await inbox_buffer.broadcast_event(user_id, "INBOX_ITEM_CONVERTED", {
        "id": item_id,
        "target_type": payload.target_type
    })
    if payload.target_type == "task":
        await inbox_buffer.broadcast_event(user_id, "TASKS_CHANGED", {})
    return {"status": "converted", "target_type": payload.target_type}
