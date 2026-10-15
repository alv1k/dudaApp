from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.entities import Recipe, RecipeIngredient, PantryItem
from app.schemas.dto import RecipeCreate, RecipeResponse

router = APIRouter(prefix="/recipes", tags=["Recipes"])

def check_can_cook(recipe: Recipe, db: Session) -> bool:
    """Проверяет, хватает ли продуктов в Pantry для приготовления рецепта."""
    if not recipe.ingredients:
        return True
    for ing in recipe.ingredients:
        # Ищем совпадение названия продукта в Pantry (регистронезависимо)
        pantry_match = db.query(PantryItem).filter(
            PantryItem.name.ilike(f"%{ing.name}%")
        ).first()
        if not pantry_match or pantry_match.quantity < ing.quantity:
            return False
    return True

@router.get("", response_model=List[RecipeResponse])
def get_recipes(can_cook_only: bool = False, db: Session = Depends(get_db)):
    recipes = db.query(Recipe).all()
    results = []
    for r in recipes:
        can_cook = check_can_cook(r, db)
        if can_cook_only and not can_cook:
            continue
        r_dict = RecipeResponse.model_validate(r)
        r_dict.can_cook = can_cook
        results.append(r_dict)
    return results

@router.post("", response_model=RecipeResponse)
def create_recipe(payload: RecipeCreate, db: Session = Depends(get_db)):
    recipe = Recipe(
        title=payload.title,
        description=payload.description,
        instructions=payload.instructions,
        prep_time_minutes=payload.prep_time_minutes,
    )
    db.add(recipe)
    db.flush()

    for ing in payload.ingredients:
        db.add(RecipeIngredient(
            recipe_id=recipe.id,
            name=ing.name,
            quantity=ing.quantity,
            unit=ing.unit,
        ))

    db.commit()
    db.refresh(recipe)
    res = RecipeResponse.model_validate(recipe)
    res.can_cook = check_can_cook(recipe, db)
    return res

@router.post("/{recipe_id}/cook")
def cook_recipe(recipe_id: int, db: Session = Depends(get_db)):
    """Списывает количество ингредиентов из кладовой."""
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")

    deducted = []
    for ing in recipe.ingredients:
        pantry_item = db.query(PantryItem).filter(
            PantryItem.name.ilike(f"%{ing.name}%")
        ).first()
        if pantry_item:
            pantry_item.quantity = max(0.0, round(pantry_item.quantity - ing.quantity, 2))
            deducted.append({"name": pantry_item.name, "new_quantity": pantry_item.quantity})

    db.commit()
    return {"status": "cooked", "deducted_ingredients": deducted}

@router.delete("/{recipe_id}")
def delete_recipe(recipe_id: int, db: Session = Depends(get_db)):
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")
    db.delete(recipe)
    db.commit()
    return {"status": "deleted"}
