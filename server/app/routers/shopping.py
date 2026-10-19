from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.entities import ShoppingItem, User
from app.auth import get_optional_current_user
from app.schemas.dto import ShoppingItemCreate, ShoppingItemUpdate, ShoppingItemResponse

router = APIRouter(prefix="/shopping", tags=["Shopping"])

@router.get("", response_model=List[ShoppingItemResponse])
def get_shopping_items(
    bought: Optional[bool] = None,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(ShoppingItem)
    if current_user:
        query = query.filter(ShoppingItem.user_id == current_user.id)
    else:
        query = query.filter(ShoppingItem.user_id.is_(None))

    if bought is not None:
        query = query.filter(ShoppingItem.is_bought == bought)
    return query.order_by(ShoppingItem.is_bought.asc(), ShoppingItem.created_at.desc()).all()

@router.post("", response_model=ShoppingItemResponse)
def create_shopping_item(
    payload: ShoppingItemCreate,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    user_id = current_user.id if current_user else None
    data = payload.model_dump()
    data["user_id"] = user_id
    item = ShoppingItem(**data)
    db.add(item)
    db.commit()
    db.refresh(item)
    return item

@router.patch("/{item_id}", response_model=ShoppingItemResponse)
def update_shopping_item(
    item_id: int,
    payload: ShoppingItemUpdate,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(ShoppingItem).filter(ShoppingItem.id == item_id)
    if current_user:
        query = query.filter(ShoppingItem.user_id == current_user.id)
    else:
        query = query.filter(ShoppingItem.user_id.is_(None))

    item = query.first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    data = payload.model_dump(exclude_unset=True)
    for key, value in data.items():
        setattr(item, key, value)

    db.commit()
    db.refresh(item)
    return item

@router.post("/{item_id}/toggle", response_model=ShoppingItemResponse)
def toggle_shopping_item(
    item_id: int,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(ShoppingItem).filter(ShoppingItem.id == item_id)
    if current_user:
        query = query.filter(ShoppingItem.user_id == current_user.id)
    else:
        query = query.filter(ShoppingItem.user_id.is_(None))

    item = query.first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    item.is_bought = not item.is_bought
    db.commit()
    db.refresh(item)
    return item

@router.delete("/{item_id}")
def delete_shopping_item(
    item_id: int,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(ShoppingItem).filter(ShoppingItem.id == item_id)
    if current_user:
        query = query.filter(ShoppingItem.user_id == current_user.id)
    else:
        query = query.filter(ShoppingItem.user_id.is_(None))

    item = query.first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    db.delete(item)
    db.commit()
    return {"status": "deleted"}

@router.post("/clear-bought")
def clear_bought_items(
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(ShoppingItem).filter(ShoppingItem.is_bought == True)
    if current_user:
        query = query.filter(ShoppingItem.user_id == current_user.id)
    else:
        query = query.filter(ShoppingItem.user_id.is_(None))

    query.delete(synchronize_session=False)
    db.commit()
    return {"status": "cleared"}
