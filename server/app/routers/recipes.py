from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import or_, func
from app.database import get_db
from app.models.entities import Recipe, RecipeIngredient, PantryItem, User
from app.auth import get_optional_current_user
from app.schemas.dto import RecipeCreate, RecipeResponse

router = APIRouter(prefix="/recipes", tags=["Recipes"])

# Каталог эталонных рецептов очищен по запросу пользователя
CURATED_CATALOG = []


def evaluate_recipe(recipe: Recipe, pantry_items: List[PantryItem]) -> dict:
    """Сопоставляет ингредиенты рецепта с наличием в кладовой."""
    available = []
    missing = []

    ingredients = recipe.ingredients if recipe and recipe.ingredients else []

    for ing in ingredients:
        if not ing:
            continue
        ing_name = ing.name or "Ингредиент"
        ing_clean = ing_name.strip().lower()
        ing_unit = ing.unit or "шт"
        matched_item = None
        for p in pantry_items:
            if not p or not p.name:
                continue
            p_clean = p.name.strip().lower()
            if p_clean in ing_clean or ing_clean in p_clean:
                matched_item = p
                break

        pantry_qty = matched_item.quantity if matched_item else None
        ing_qty = ing.quantity if ing.quantity is not None else 1.0

        if matched_item and (pantry_qty is None or pantry_qty >= ing_qty):
            available.append(f"{ing_name} ({ing_qty} {ing_unit})")
        else:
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
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    # Автоматическое наполнение рецептами при первом обращении
    seed_recipes_if_needed(db)

    # Рецепты: общие (user_id is None) плюс личные рецепты текущего пользователя
    if current_user:
        query = db.query(Recipe).filter(
            or_(Recipe.user_id.is_(None), Recipe.user_id == current_user.id)
        )
    else:
        query = db.query(Recipe).filter(Recipe.user_id.is_(None))

    if category and category != "all":
        query = query.filter(Recipe.category == category)
    if favorite_only:
        query = query.filter(Recipe.is_favorite == True)

    recipes = query.all()

    # Продукты в кладовой именно текущего пользователя (или гостя)
    pantry_query = db.query(PantryItem)
    if current_user:
        pantry_query = pantry_query.filter(PantryItem.user_id == current_user.id)
    else:
        pantry_query = pantry_query.filter(PantryItem.user_id.is_(None))
    pantry_items = pantry_query.all()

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
def reload_curated_catalog(db: Session = Depends(get_db)):
    """Принудительная очистка/обновление онлайн-библиотеки рецептов."""
    seed_recipes_if_needed(db)
    total = db.query(Recipe).count()
    return {"status": "cleared", "total_recipes": total}

@router.post("/{recipe_id}/toggle-favorite", response_model=RecipeResponse)
def toggle_favorite(
    recipe_id: int,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Добавить рецепт в Избранное или убрать из Избранного."""
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")

    recipe.is_favorite = not recipe.is_favorite
    db.commit()
    db.refresh(recipe)

    pantry_query = db.query(PantryItem)
    if current_user:
        pantry_query = pantry_query.filter(PantryItem.user_id == current_user.id)
    else:
        pantry_query = pantry_query.filter(PantryItem.user_id.is_(None))
    pantry_items = pantry_query.all()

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
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    clean_title = (payload.title or "").strip()
    if not clean_title:
        raise HTTPException(status_code=400, detail="Название рецепта не может быть пустым")

    # Проверка на существование рецепта с таким же названием (регистронезависимо с поддержкой Юникода)
    existing_query = db.query(Recipe)
    if current_user:
        existing_query = existing_query.filter(
            or_(Recipe.user_id == current_user.id, Recipe.user_id.is_(None))
        )
    else:
        existing_query = existing_query.filter(Recipe.user_id.is_(None))

    clean_folded = clean_title.casefold()
    for er in existing_query.all():
        if (er.title or "").strip().casefold() == clean_folded:
            raise HTTPException(
                status_code=400,
                detail=f"Рецепт с названием «{clean_title}» уже существует"
            )

    user_id = current_user.id if current_user else None
    recipe = Recipe(
        user_id=user_id,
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

    pantry_query = db.query(PantryItem)
    if current_user:
        pantry_query = pantry_query.filter(PantryItem.user_id == current_user.id)
    else:
        pantry_query = pantry_query.filter(PantryItem.user_id.is_(None))
    pantry_items = pantry_query.all()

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
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    """Списывает количество ингредиентов из кладовой."""
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")

    pantry_query = db.query(PantryItem)
    if current_user:
        pantry_query = pantry_query.filter(PantryItem.user_id == current_user.id)
    else:
        pantry_query = pantry_query.filter(PantryItem.user_id.is_(None))
    pantry_items = pantry_query.all()

    deducted = []
    for ing in recipe.ingredients:
        ing_clean = ing.name.strip().lower()
        pantry_match = None
        for p in pantry_items:
            p_clean = p.name.strip().lower()
            if p_clean in ing_clean or ing_clean in p_clean:
                pantry_match = p
                break

        if pantry_match:
            pantry_match.quantity = max(0.0, round(pantry_match.quantity - ing.quantity, 2))
            deducted.append({"name": pantry_match.name, "new_quantity": pantry_match.quantity})

    db.commit()
    return {"status": "cooked", "deducted_ingredients": deducted}

@router.delete("/{recipe_id}")
def delete_recipe(
    recipe_id: int,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(Recipe).filter(Recipe.id == recipe_id)
    if current_user:
        query = query.filter(Recipe.user_id == current_user.id)
    else:
        query = query.filter(Recipe.user_id.is_(None))

    recipe = query.first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")
    db.delete(recipe)
    db.commit()
    return {"status": "deleted"}

