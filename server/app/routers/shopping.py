from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.entities import ShoppingItem, User
from app.auth import get_current_user
from app.schemas.dto import ShoppingItemCreate, ShoppingItemUpdate, ShoppingItemResponse

router = APIRouter(prefix="/shopping", tags=["Shopping"])

@router.get("", response_model=List[ShoppingItemResponse])
def get_shopping_items(
    bought: Optional[bool] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(ShoppingItem).filter(
        ShoppingItem.user_id == current_user.id,
        ShoppingItem.deleted_at.is_(None),
    )
    if bought is not None:
        query = query.filter(ShoppingItem.is_bought == bought)
    return query.order_by(ShoppingItem.is_bought.asc(), ShoppingItem.created_at.desc()).all()

@router.post("", response_model=ShoppingItemResponse)
def create_shopping_item(
    payload: ShoppingItemCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    data = payload.model_dump()
    data["user_id"] = current_user.id
    item = ShoppingItem(**data)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item

@router.patch("/{item_id}", response_model=ShoppingItemResponse)
def update_shopping_item(
    item_id: int,
    payload: ShoppingItemUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    item = db.query(ShoppingItem).filter(
        ShoppingItem.id == item_id,
        ShoppingItem.user_id == current_user.id,
        ShoppingItem.deleted_at.is_(None),
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Товар не найден")

    data = payload.model_dump(exclude_unset=True)
    for key, value in data.items():
        setattr(item, key, value)

    db.commit()
    db.refresh(item)
    return item

@router.post("/{item_id}/toggle", response_model=ShoppingItemResponse)
def toggle_shopping_item(
    item_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    item = db.query(ShoppingItem).filter(
        ShoppingItem.id == item_id,
        ShoppingItem.user_id == current_user.id,
        ShoppingItem.deleted_at.is_(None),
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Товар не найден")

    item.is_bought = not item.is_bought
    db.commit()
    db.refresh(item)
    return item

@router.delete("/{item_id}")
def delete_shopping_item(
    item_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    item = db.query(ShoppingItem).filter(
        ShoppingItem.id == item_id,
        ShoppingItem.user_id == current_user.id,
        ShoppingItem.deleted_at.is_(None),
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Товар не найден")
    item.deleted_at = datetime.utcnow()
    db.commit()
    return {"status": "deleted"}

@router.post("/clear-bought")
def clear_bought_items(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    items = db.query(ShoppingItem).filter(
        ShoppingItem.user_id == current_user.id,
        ShoppingItem.is_bought == True,
        ShoppingItem.deleted_at.is_(None),
    ).all()
    now = datetime.utcnow()
    for item in items:
        item.deleted_at = now
    db.commit()
    return {"status": "cleared"}
