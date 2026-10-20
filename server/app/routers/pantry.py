from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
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
)
from app.services.ai_chef import generate_chef_advice

router = APIRouter(prefix="/pantry", tags=["Pantry"])

def enrich_pantry_item(item: PantryItem) -> PantryItemResponse:
    res = PantryItemResponse.model_validate(item)
    if item.quantity is None:
        res.is_low = False
    else:
        threshold = item.min_threshold if item.min_threshold is not None else 1.0
        res.is_low = item.quantity > 0 and item.quantity <= threshold
    return res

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
    return enrich_pantry_item(item)

@router.post("/ai-suggest", response_model=AIChefResponse)
async def get_ai_chef_suggestions(
    payload: Optional[AIChefRequest] = None,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    if payload and payload.items is not None and len(payload.items) > 0:
        items = payload.items
    else:
        query = db.query(PantryItem)
        if current_user:
            query = query.filter(PantryItem.user_id == current_user.id)
        else:
            query = query.filter(PantryItem.user_id.is_(None))
        items = query.all()

    return await generate_chef_advice(items)

@router.patch("/{item_id}", response_model=PantryItemResponse)
def update_pantry_item(
    item_id: int,
    payload: PantryItemUpdate,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(PantryItem).filter(PantryItem.id == item_id)
    if current_user:
        query = query.filter(PantryItem.user_id == current_user.id)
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
    return enrich_pantry_item(item)

@router.post("/{item_id}/adjust", response_model=PantryItemResponse)
def adjust_pantry_quantity(
    item_id: int,
    payload: PantryItemAdjust,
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
    return enrich_pantry_item(item)

@router.delete("/{item_id}")
def delete_pantry_item(
    item_id: int,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(PantryItem).filter(PantryItem.id == item_id)
    if current_user:
        query = query.filter(PantryItem.user_id == current_user.id)
    else:
        query = query.filter(PantryItem.user_id.is_(None))

    item = query.first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    db.delete(item)
    db.commit()
    return {"status": "deleted"}

