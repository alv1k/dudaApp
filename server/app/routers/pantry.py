from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.entities import PantryItem, ShoppingItem
from app.schemas.dto import (
    PantryItemCreate,
    PantryItemUpdate,
    PantryItemAdjust,
    PantryItemResponse,
)

router = APIRouter(prefix="/pantry", tags=["Pantry"])

def enrich_pantry_item(item: PantryItem) -> PantryItemResponse:
    res = PantryItemResponse.model_validate(item)
    res.is_low = item.quantity <= item.min_threshold
    return res

@router.get("", response_model=List[PantryItemResponse])
def get_pantry_items(category: Optional[str] = None, db: Session = Depends(get_db)):
    query = db.query(PantryItem)
    if category:
        query = query.filter(PantryItem.category == category)
    items = query.order_by(PantryItem.category, PantryItem.name).all()
    return [enrich_pantry_item(it) for it in items]

@router.post("", response_model=PantryItemResponse)
def create_pantry_item(payload: PantryItemCreate, db: Session = Depends(get_db)):
    item = PantryItem(**payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return enrich_pantry_item(item)

@router.patch("/{item_id}", response_model=PantryItemResponse)
def update_pantry_item(item_id: int, payload: PantryItemUpdate, db: Session = Depends(get_db)):
    item = db.query(PantryItem).filter(PantryItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    data = payload.model_dump(exclude_unset=True)
    for key, value in data.items():
        setattr(item, key, value)

    db.commit()
    db.refresh(item)
    return enrich_pantry_item(item)

@router.post("/{item_id}/adjust", response_model=PantryItemResponse)
def adjust_pantry_quantity(item_id: int, payload: PantryItemAdjust, db: Session = Depends(get_db)):
    item = db.query(PantryItem).filter(PantryItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    item.quantity = max(0.0, round(item.quantity + payload.delta, 2))
    
    # Если количество упало ниже или равно минимальному порогу, создаем рекомендацию в список покупок
    if item.quantity <= item.min_threshold:
        existing_shopping = db.query(ShoppingItem).filter(
            ShoppingItem.name == item.name, ShoppingItem.is_bought == False
        ).first()
        if not existing_shopping:
            new_shop = ShoppingItem(
                name=item.name,
                quantity=1.0,
                unit=item.unit,
                category=item.category,
                from_pantry=True,
            )
            db.add(new_shop)

    db.commit()
    db.refresh(item)
    return enrich_pantry_item(item)

@router.delete("/{item_id}")
def delete_pantry_item(item_id: int, db: Session = Depends(get_db)):
    item = db.query(PantryItem).filter(PantryItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    db.delete(item)
    db.commit()
    return {"status": "deleted"}
