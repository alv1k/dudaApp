import re
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from app.database import get_db
from app.models.entities import Recipe, RecipeIngredient, PantryItem, User
from app.auth import get_current_user, get_current_admin_user
from app.schemas.dto import RecipeCreate, RecipeResponse

router = APIRouter(prefix="/recipes", tags=["Recipes"])

# Каталог эталонных рецептов очищен по запросу пользователя
CURATED_CATALOG = []

# Коэффициенты пересчёта совместимых единиц измерения
_UNIT_FACTORS = {
    ("кг", "г"): 1000.0,
    ("г", "кг"): 0.001,
    ("л", "мл"): 1000.0,
    ("мл", "л"): 0.001,
    ("kg", "g"): 1000.0,
    ("g", "kg"): 0.001,
    ("l", "ml"): 1000.0,
    ("ml", "l"): 0.001,
}


def _normalize_unit(unit: Optional[str]) -> str:
    return (unit or "").strip().lower().replace("ё", "е")


def _name_tokens(name: Optional[str]) -> set:
    return {
        token
        for token in re.split(r"[^0-9a-zа-я]+", (name or "").strip().lower().replace("ё", "е"))
        if len(token) >= 3 and not token.isdigit()
    }


def convert_quantity(quantity: float, from_unit: Optional[str], to_unit: Optional[str]) -> Optional[float]:
    """Пересчитывает количество между совместимыми единицами; None — единицы несопоставимы."""
    src = _normalize_unit(from_unit)
    dst = _normalize_unit(to_unit)
    if not src or not dst or src == dst:
        return quantity
    factor = _UNIT_FACTORS.get((src, dst))
    if factor is None:
        return None
    return quantity * factor


def find_pantry_match(pantry_items: List[PantryItem], ingredient_name: Optional[str]) -> Optional[PantryItem]:
    """Ищет продукт кладовой для ингредиента: точное имя, затем пересечение слов (без подстрок)."""
    ing_clean = (ingredient_name or "").strip().lower()
    if not ing_clean:
        return None
    for p in pantry_items:
        if p and p.name and p.name.strip().lower() == ing_clean:
            return p
    ing_tokens = _name_tokens(ing_clean)
    if not ing_tokens:
        return None
    for p in pantry_items:
        if not p or not p.name:
            continue
        if ing_tokens & _name_tokens(p.name):
            return p
    return None


def evaluate_recipe(recipe: Recipe, pantry_items: List[PantryItem]) -> dict:
    """Сопоставляет ингредиенты рецепта с наличием в кладовой."""
    available = []
    missing = []

    ingredients = recipe.ingredients if recipe and recipe.ingredients else []

    for ing in ingredients:
        if not ing:
            continue
        ing_name = ing.name or "Ингредиент"
        ing_unit = ing.unit or "шт"
        ing_qty = ing.quantity if ing.quantity is not None else 1.0

        matched_item = find_pantry_match(pantry_items, ing_name)
        if matched_item:
            pantry_qty = matched_item.quantity
            if pantry_qty is None:
                available.append(f"{ing_name} ({ing_qty} {ing_unit})")
                continue
            required_qty = convert_quantity(ing_qty, ing_unit, matched_item.unit)
            if required_qty is not None and pantry_qty >= required_qty:
                available.append(f"{ing_name} ({ing_qty} {ing_unit})")
                continue

        missing.append(f"{ing_name} ({ing_qty} {ing_unit})")

    can_cook = len(missing) == 0
    return {
        "can_cook": can_cook,
        "missing_ingredients_count": len(missing),
        "missing_ingredients": missing,
        "available_ingredients": available,
    }

def seed_recipes_if_needed(db: Session):
    """Очищает устаревшие дефолтные рецепты без привязки к пользователю."""
    default_recipes = db.query(Recipe).filter(Recipe.user_id.is_(None)).all()
    if default_recipes:
        for r in default_recipes:
            db.delete(r)
        db.commit()

@router.get("", response_model=List[RecipeResponse])
def get_recipes(
    category: Optional[str] = None,          # "drinks", "soup", "main", "sauce", "dessert"
    can_cook_only: bool = False,             # Только если хватает всех продуктов
    max_missing: Optional[int] = None,       # Например 2: показывать рецепты, где не хватает <= 2 ингредиентов
    favorite_only: bool = False,             # Только из Избранного
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Рецепты строго привязаны к текущему пользователю
    query = db.query(Recipe).filter(
        Recipe.user_id == current_user.id,
        Recipe.deleted_at.is_(None),
    )

    if category and category != "all":
        query = query.filter(Recipe.category == category)
    if favorite_only:
        query = query.filter(Recipe.is_favorite == True)

    recipes = query.all()

    # Продукты в кладовой пользователя
    pantry_items = db.query(PantryItem).filter(PantryItem.user_id == current_user.id).all()

    results = []
    for r in recipes:
        try:
            eval_data = evaluate_recipe(r, pantry_items)

            if can_cook_only and not eval_data["can_cook"]:
                continue
            if max_missing is not None and eval_data["missing_ingredients_count"] > max_missing:
                continue

            r_dict = RecipeResponse.model_validate(r)
            r_dict.can_cook = eval_data["can_cook"]
            r_dict.missing_ingredients_count = eval_data["missing_ingredients_count"]
            r_dict.missing_ingredients = eval_data["missing_ingredients"]
            r_dict.available_ingredients = eval_data["available_ingredients"]
            results.append(r_dict)
        except Exception as err:
            print(f"[RECIPES] Error processing recipe #{getattr(r, 'id', None)}: {err}", flush=True)
            continue

    # Сортировка: сначала полностью доступные (can_cook), затем где не хватает меньше продуктов
    results.sort(key=lambda x: (not x.is_favorite, not x.can_cook, x.missing_ingredients_count))
    return results

@router.post("/seed-catalog", response_model=dict)
def reload_curated_catalog(
    admin: User = Depends(get_current_admin_user),
    db: Session = Depends(get_db)
):
    """Принудительная очистка/обновление онлайн-библиотеки рецептов (только администратор)."""
    seed_recipes_if_needed(db)
    total = db.query(Recipe).count()
    return {"status": "cleared", "total_recipes": total}

@router.post("/{recipe_id}/toggle-favorite", response_model=RecipeResponse)
def toggle_favorite(
    recipe_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Добавить рецепт в Избранное или убрать из Избранного."""
    recipe = db.query(Recipe).filter(
        Recipe.id == recipe_id,
        Recipe.user_id == current_user.id,
        Recipe.deleted_at.is_(None),
    ).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Рецепт не найден")

    recipe.is_favorite = not recipe.is_favorite
    db.commit()
    db.refresh(recipe)

    pantry_items = db.query(PantryItem).filter(PantryItem.user_id == current_user.id).all()
    eval_data = evaluate_recipe(recipe, pantry_items)
    res = RecipeResponse.model_validate(recipe)
    res.can_cook = eval_data["can_cook"]
    res.missing_ingredients_count = eval_data["missing_ingredients_count"]
    res.missing_ingredients = eval_data["missing_ingredients"]
    res.available_ingredients = eval_data["available_ingredients"]
    return res

@router.post("", response_model=RecipeResponse)
def create_recipe(
    payload: RecipeCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    clean_title = (payload.title or "").strip()
    if not clean_title:
        raise HTTPException(status_code=400, detail="Название рецепта не может быть пустым")

    # Проверка на существование рецепта с таким же названием у данного пользователя
    existing = db.query(Recipe).filter(
        Recipe.user_id == current_user.id,
        Recipe.deleted_at.is_(None),
        func.lower(Recipe.title) == clean_title.lower()
    ).first()
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"Рецепт с названием «{clean_title}» уже существует"
        )

    recipe = Recipe(
        user_id=current_user.id,
        title=clean_title,
        description=payload.description,
        category=payload.category or "main",
        instructions=payload.instructions,
        prep_time_minutes=payload.prep_time_minutes,
        is_favorite=payload.is_favorite or False,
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

    pantry_items = db.query(PantryItem).filter(PantryItem.user_id == current_user.id).all()
    eval_data = evaluate_recipe(recipe, pantry_items)
    res = RecipeResponse.model_validate(recipe)
    res.can_cook = eval_data["can_cook"]
    res.missing_ingredients_count = eval_data["missing_ingredients_count"]
    res.missing_ingredients = eval_data["missing_ingredients"]
    res.available_ingredients = eval_data["available_ingredients"]
    return res

@router.post("/{recipe_id}/cook")
def cook_recipe(
    recipe_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Списывает количество ингредиентов из кладовой текущего пользователя."""
    recipe = db.query(Recipe).filter(
        Recipe.id == recipe_id,
        Recipe.user_id == current_user.id,
        Recipe.deleted_at.is_(None),
    ).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Рецепт не найден")

    pantry_items = db.query(PantryItem).filter(PantryItem.user_id == current_user.id).all()

    deducted = []
    skipped = []
    for ing in recipe.ingredients:
        ing_qty = ing.quantity if ing.quantity is not None else 1.0
        pantry_match = find_pantry_match(pantry_items, ing.name)
        if not pantry_match:
            skipped.append({"name": ing.name, "reason": "not_in_pantry"})
            continue
        if pantry_match.quantity is None:
            skipped.append({"name": pantry_match.name, "reason": "unknown_quantity"})
            continue
        required_qty = convert_quantity(ing_qty, ing.unit, pantry_match.unit)
        if required_qty is None:
            skipped.append({"name": pantry_match.name, "reason": "unit_mismatch"})
            continue
        if pantry_match.quantity < required_qty:
            skipped.append({"name": pantry_match.name, "reason": "not_enough"})
            continue
        pantry_match.quantity = max(0.0, round(pantry_match.quantity - required_qty, 2))
        deducted.append({"name": pantry_match.name, "new_quantity": pantry_match.quantity})

    db.commit()
    return {"status": "cooked", "deducted_ingredients": deducted, "skipped_ingredients": skipped}

@router.delete("/{recipe_id}")
def delete_recipe(
    recipe_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    recipe = db.query(Recipe).filter(
        Recipe.id == recipe_id,
        Recipe.user_id == current_user.id,
        Recipe.deleted_at.is_(None),
    ).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Рецепт не найден")
    recipe.deleted_at = datetime.utcnow()
    db.commit()
    return {"status": "deleted"}
