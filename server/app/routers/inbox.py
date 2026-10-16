from datetime import datetime
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.entities import InboxItem, Task, PantryItem, ShoppingItem, Recipe
from app.schemas.dto import (
    InboxItemCreate,
    InboxItemResponse,
    InboxItemConvert,
)

router = APIRouter(prefix="/inbox", tags=["Inbox"])

@router.get("", response_model=List[InboxItemResponse])
def get_inbox_items(only_pending: bool = True, db: Session = Depends(get_db)):
    query = db.query(InboxItem)
    if only_pending:
        query = query.filter(InboxItem.is_processed == False)
    return query.order_by(InboxItem.created_at.desc()).all()

@router.post("", response_model=InboxItemResponse)
def create_inbox_item(payload: InboxItemCreate, db: Session = Depends(get_db)):
    # Защита от дублирования: если такая же запись создана менее 2 секунд назад, возвращаем ее
    recent = (
        db.query(InboxItem)
        .filter(InboxItem.raw_text == payload.raw_text, InboxItem.source == payload.source)
        .order_by(InboxItem.created_at.desc())
        .first()
    )
    if recent and (datetime.utcnow() - recent.created_at).total_seconds() < 2:
        return recent

    item = InboxItem(raw_text=payload.raw_text, source=payload.source)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item

@router.delete("/{item_id}")
def delete_inbox_item(item_id: int, db: Session = Depends(get_db)):
    item = db.query(InboxItem).filter(InboxItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    db.delete(item)
    db.commit()
    return {"status": "deleted"}

@router.post("/{item_id}/convert")
def convert_inbox_item(item_id: int, payload: InboxItemConvert, db: Session = Depends(get_db)):
    item = db.query(InboxItem).filter(InboxItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    target_title = payload.title or item.raw_text

    if payload.target_type == "task":
        new_task = Task(
            title=target_title,
            timeframe=payload.timeframe or "today",
            is_completed=False,
        )
        db.add(new_task)
    elif payload.target_type == "pantry":
        new_pantry = PantryItem(
            name=target_title,
            category=payload.category or "other",
            quantity=payload.quantity or 1.0,
            unit=payload.unit or "шт",
        )
        db.add(new_pantry)
    elif payload.target_type == "shopping":
        new_shopping = ShoppingItem(
            name=target_title,
            quantity=payload.quantity or 1.0,
            unit=payload.unit or "шт",
            is_bought=False,
        )
        db.add(new_shopping)
    elif payload.target_type == "recipe":
        new_recipe = Recipe(
            title=target_title,
            description=f"Создано из буфера: {item.raw_text}",
        )
        db.add(new_recipe)
    else:
        raise HTTPException(status_code=400, detail="Invalid target_type")

    item.is_processed = True
    db.commit()
    return {"status": "converted", "target_type": payload.target_type}
