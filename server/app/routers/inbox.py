from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.entities import InboxItem, Task, PantryItem, ShoppingItem, Recipe, User
from app.auth import get_optional_current_user
from app.schemas.dto import (
    InboxItemCreate,
    InboxItemResponse,
    InboxItemConvert,
)

router = APIRouter(prefix="/inbox", tags=["Inbox"])

@router.get("", response_model=List[InboxItemResponse])
def get_inbox_items(
    only_pending: bool = True,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(InboxItem)
    if current_user:
        query = query.filter(InboxItem.user_id == current_user.id)
    else:
        query = query.filter(InboxItem.user_id.is_(None))

    if only_pending:
        query = query.filter(InboxItem.is_processed == False)
    return query.order_by(InboxItem.created_at.desc()).all()

@router.post("", response_model=InboxItemResponse)
def create_inbox_item(
    payload: InboxItemCreate,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    user_id = current_user.id if current_user else None
    # Защита от дублирования: если такая же запись создана менее 2 секунд назад, возвращаем ее
    query = db.query(InboxItem).filter(
        InboxItem.raw_text == payload.raw_text,
        InboxItem.source == payload.source
    )
    if user_id:
        query = query.filter(InboxItem.user_id == user_id)
    else:
        query = query.filter(InboxItem.user_id.is_(None))

    recent = query.order_by(InboxItem.created_at.desc()).first()
    if recent and (datetime.utcnow() - recent.created_at).total_seconds() < 2:
        return recent

    item = InboxItem(
        user_id=user_id,
        raw_text=payload.raw_text,
        source=payload.source
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item

@router.delete("/{item_id}")
def delete_inbox_item(
    item_id: int,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(InboxItem).filter(InboxItem.id == item_id)
    if current_user:
        query = query.filter(InboxItem.user_id == current_user.id)
    else:
        query = query.filter(InboxItem.user_id.is_(None))

    item = query.first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    db.delete(item)
    db.commit()
    return {"status": "deleted"}

@router.post("/{item_id}/convert")
def convert_inbox_item(
    item_id: int,
    payload: InboxItemConvert,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(InboxItem).filter(InboxItem.id == item_id)
    if current_user:
        query = query.filter(InboxItem.user_id == current_user.id)
    else:
        query = query.filter(InboxItem.user_id.is_(None))

    item = query.first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    target_title = payload.title or item.raw_text
    user_id = current_user.id if current_user else None

    if payload.target_type == "task":
        new_task = Task(
            user_id=user_id,
            title=target_title,
            timeframe=payload.timeframe or "today",
            is_completed=False,
        )
        db.add(new_task)
    elif payload.target_type == "pantry":
        new_pantry = PantryItem(
            user_id=user_id,
            name=target_title,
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
        new_recipe = Recipe(
            user_id=user_id,
            title=target_title,
            description=f"Создано из буфера: {item.raw_text}",
        )
        db.add(new_recipe)
    else:
        raise HTTPException(status_code=400, detail="Invalid target_type")

    item.is_processed = True
    db.commit()
    return {"status": "converted", "target_type": payload.target_type}
