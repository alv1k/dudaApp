from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import or_
from app.database import get_db
from app.models.entities import Recipe, RecipeIngredient, PantryItem, User
from app.auth import get_optional_current_user
from app.schemas.dto import RecipeCreate, RecipeResponse

router = APIRouter(prefix="/recipes", tags=["Recipes"])

# 20 эталонных рецептов, распределенных по 5 категориям
CURATED_CATALOG = [
    # 1. Напитки (drinks)
    {
        "title": "Облепиховый чай с медом",
        "description": "Согревающий витаминный напиток с легкой кислинкой и пряным ароматом",
        "category": "drinks",
        "prep_time_minutes": 10,
        "instructions": "Размять облепиху, залить горячей водой с черным чаем, дать настояться 5 минут и добавить мед.",
        "ingredients": [
            {"name": "Облепиха", "quantity": 50.0, "unit": "г"},
            {"name": "Мед", "quantity": 30.0, "unit": "г"},
            {"name": "Чай черный", "quantity": 10.0, "unit": "г"},
        ],
    },
    {
        "title": "Домашний ягодный морс",
        "description": "Освежающий морс из лесных ягод",
        "category": "drinks",
        "prep_time_minutes": 15,
        "instructions": "Ягоды отжать, жмых проварить с сахаром 5 минут, процедить и соединить с соком.",
        "ingredients": [
            {"name": "Ягоды", "quantity": 200.0, "unit": "г"},
            {"name": "Сахар", "quantity": 50.0, "unit": "г"},
        ],
    },
    {
        "title": "Лимонад с мятой",
        "description": "Классический домашний цитрусовый лимонад со льдом",
        "category": "drinks",
        "prep_time_minutes": 10,
        "instructions": "Выжать сок лимона, растереть листья мяты с сахаром, разбавить охлажденной водой.",
        "ingredients": [
            {"name": "Лимон", "quantity": 1.0, "unit": "шт"},
            {"name": "Сахар", "quantity": 60.0, "unit": "г"},
            {"name": "Мята", "quantity": 10.0, "unit": "г"},
        ],
    },
    {
        "title": "Какао на молоке",
        "description": "Нежное сливочное какао с шоколадным вкусом",
        "category": "drinks",
        "prep_time_minutes": 7,
        "instructions": "Смешать какао с сахаром, залить горячим молоком, непрерывно помешивая венчиком.",
        "ingredients": [
            {"name": "Молоко", "quantity": 400.0, "unit": "мл"},
            {"name": "Какао", "quantity": 20.0, "unit": "г"},
            {"name": "Сахар", "quantity": 20.0, "unit": "г"},
        ],
    },

    # 2. Супы (soup)
    {
        "title": "Домашний борщ со сметаной",
        "description": "Насыщенный традиционный борщ на мясном бульоне",
        "category": "soup",
        "prep_time_minutes": 50,
        "instructions": "Сварить мясо, пассеровать свеклу с морковью и луком, заправить капустой и картофелем.",
        "ingredients": [
            {"name": "Фарш домашний", "quantity": 300.0, "unit": "г"},
            {"name": "Картофель", "quantity": 300.0, "unit": "г"},
            {"name": "Сметана", "quantity": 50.0, "unit": "г"},
            {"name": "Масло сливочное", "quantity": 20.0, "unit": "г"},
        ],
    },
    {
        "title": "Куриный суп с вермишелью",
        "description": "Легкий прозрачный бульон с нежными овощами",
        "category": "soup",
        "prep_time_minutes": 30,
        "instructions": "Отварить курицу, добавить нарезанный картофель, спассерованные морковь с луком и вермишель.",
        "ingredients": [
            {"name": "Куриное филе", "quantity": 300.0, "unit": "г"},
            {"name": "Макароны твердых сортов", "quantity": 100.0, "unit": "г"},
            {"name": "Картофель", "quantity": 200.0, "unit": "г"},
            {"name": "Масло сливочное", "quantity": 20.0, "unit": "г"},
        ],
    },
    {
        "title": "Сырный крем-суп",
        "description": "Бархатистый сырный суп с сухариками",
        "category": "soup",
        "prep_time_minutes": 25,
        "instructions": "Отварить картофель, распустить плавленый сыр в горячем бульоне, пробить блендером.",
        "ingredients": [
            {"name": "Картофель", "quantity": 300.0, "unit": "г"},
            {"name": "Сыр", "quantity": 150.0, "unit": "г"},
            {"name": "Молоко", "quantity": 150.0, "unit": "мл"},
            {"name": "Масло сливочное", "quantity": 20.0, "unit": "г"},
        ],
    },

    # 3. Вторые блюда (main)
    {
        "title": "Паста с говяжьим фаршем",
        "description": "Быстрый сытный ужин по-итальянски за 20 минут",
        "category": "main",
        "prep_time_minutes": 20,
        "instructions": "Обжарить фарш до золотистой корочки, отварить пасту аль-денте, соединить со сливочным маслом.",
        "ingredients": [
            {"name": "Макароны твердых сортов", "quantity": 300.0, "unit": "г"},
            {"name": "Фарш домашний", "quantity": 400.0, "unit": "г"},
            {"name": "Масло сливочное", "quantity": 30.0, "unit": "г"},
        ],
    },
    {
        "title": "Отварной рис с маслом",
        "description": "Идеальный рассыпчатый гарнир из жасминового риса",
        "category": "main",
        "prep_time_minutes": 15,
        "instructions": "Промыть рис, варить в пропорции 1:2 на слабом огне 12 минут, вмешать сливочное масло.",
        "ingredients": [
            {"name": "Рис жасмин", "quantity": 200.0, "unit": "г"},
            {"name": "Масло сливочное", "quantity": 20.0, "unit": "г"},
        ],
    },
    {
        "title": "Домашний плов с мясом",
        "description": "Ароматный рассыпчатый рис с нежным мясом и специями",
        "category": "main",
        "prep_time_minutes": 45,
        "instructions": "Обжарить мясо с луком и морковью (зирвак), засыпать рис, залить водой и томить под крышкой.",
        "ingredients": [
            {"name": "Рис жасмин", "quantity": 350.0, "unit": "г"},
            {"name": "Фарш домашний", "quantity": 350.0, "unit": "г"},
            {"name": "Масло сливочное", "quantity": 30.0, "unit": "г"},
        ],
    },
    {
        "title": "Запеченный картофель по-деревенски",
        "description": "Румяные дольки картофеля с золотистой хрустящей корочкой",
        "category": "main",
        "prep_time_minutes": 35,
        "instructions": "Картофель нарезать дольками, полить маслом, посолить и запекать при 200°C 30 минут.",
        "ingredients": [
            {"name": "Картофель", "quantity": 500.0, "unit": "г"},
            {"name": "Масло сливочное", "quantity": 30.0, "unit": "г"},
            {"name": "Чеснок", "quantity": 15.0, "unit": "г"},
        ],
    },

    # 4. Соусы (sauce)
    {
        "title": "Сливочно-чесночный соус",
        "description": "Универсальный соус для пасты, мяса и картофеля",
        "category": "sauce",
        "prep_time_minutes": 10,
        "instructions": "Растопить сливочное масло, прогреть измельченный чеснок, добавить сметану или сливки, перемешать.",
        "ingredients": [
            {"name": "Сметана", "quantity": 150.0, "unit": "г"},
            {"name": "Чеснок", "quantity": 15.0, "unit": "г"},
            {"name": "Масло сливочное", "quantity": 20.0, "unit": "г"},
        ],
    },
    {
        "title": "Томатный соус для пасты",
        "description": "Пряный томатный соус к макаронам и рису",
        "category": "sauce",
        "prep_time_minutes": 12,
        "instructions": "Потушить томатную пасту с маслом, чесноком и щепоткой сахара для идеального баланса.",
        "ingredients": [
            {"name": "Томатная паста", "quantity": 120.0, "unit": "г"},
            {"name": "Чеснок", "quantity": 10.0, "unit": "г"},
            {"name": "Сахар", "quantity": 10.0, "unit": "г"},
            {"name": "Масло сливочное", "quantity": 15.0, "unit": "г"},
        ],
    },

    # 5. Десерты (dessert)
    {
        "title": "Пышные сырники со сметаной",
        "description": "Золотистые нежные сырники с ванильным ароматом",
        "category": "dessert",
        "prep_time_minutes": 20,
        "instructions": "Творог смешать с сахаром и мукой, сформировать шайбочки и обжарить на сливочном масле.",
        "ingredients": [
            {"name": "Творог", "quantity": 350.0, "unit": "г"},
            {"name": "Сахар", "quantity": 40.0, "unit": "г"},
            {"name": "Масло сливочное", "quantity": 25.0, "unit": "г"},
            {"name": "Сметана", "quantity": 50.0, "unit": "г"},
        ],
    },
    {
        "title": "Классические тонкие блинчики",
        "description": "Кружевные домашние блины к чаю",
        "category": "dessert",
        "prep_time_minutes": 25,
        "instructions": "Замешать тесто на теплом молоке с сахаром и мукой, выпекать на смазанной маслом сковороде.",
        "ingredients": [
            {"name": "Молоко", "quantity": 500.0, "unit": "мл"},
            {"name": "Сахар", "quantity": 30.0, "unit": "г"},
            {"name": "Масло сливочное", "quantity": 30.0, "unit": "г"},
        ],
    },
]

def evaluate_recipe(recipe: Recipe, pantry_items: List[PantryItem]) -> dict:
    """Сопоставляет ингредиенты рецепта с наличием в кладовой."""
    available = []
    missing = []

    for ing in recipe.ingredients:
        ing_clean = ing.name.strip().lower()
        matched_item = None
        for p in pantry_items:
            p_clean = p.name.strip().lower()
            # Регистронезависимое совпадение подстроки в названии продукта
            if p_clean in ing_clean or ing_clean in p_clean:
                matched_item = p
                break

        if matched_item and matched_item.quantity >= ing.quantity:
            available.append(f"{ing.name} ({ing.quantity} {ing.unit})")
        else:
            missing.append(f"{ing.name} ({ing.quantity} {ing.unit})")

    can_cook = len(missing) == 0
    return {
        "can_cook": can_cook,
        "missing_ingredients_count": len(missing),
        "missing_ingredients": missing,
        "available_ingredients": available,
    }

def seed_recipes_if_needed(db: Session):
    """Наполняет базу данных эталонными рецептами, если рецептов меньше 5."""
    count = db.query(Recipe).count()
    if count >= 5:
        return

    for rec_data in CURATED_CATALOG:
        existing = db.query(Recipe).filter(Recipe.title == rec_data["title"]).first()
        if existing:
            continue
        r = Recipe(
            title=rec_data["title"],
            description=rec_data["description"],
            category=rec_data.get("category", "main"),
            prep_time_minutes=rec_data.get("prep_time_minutes", 20),
            instructions=rec_data.get("instructions", ""),
            is_favorite=False,
        )
        db.add(r)
        db.flush()
        for ing in rec_data["ingredients"]:
            db.add(RecipeIngredient(
                recipe_id=r.id,
                name=ing["name"],
                quantity=ing["quantity"],
                unit=ing["unit"],
            ))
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

    # Сортировка: сначала полностью доступные (can_cook), затем где не хватает меньше продуктов
    results.sort(key=lambda x: (not x.is_favorite, not x.can_cook, x.missing_ingredients_count))
    return results

@router.post("/seed-catalog", response_model=dict)
def reload_curated_catalog(db: Session = Depends(get_db)):
    """Принудительная загрузка/обновление онлайн-библиотеки рецептов."""
    seed_recipes_if_needed(db)
    total = db.query(Recipe).count()
    return {"status": "synced", "total_recipes": total}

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
    user_id = current_user.id if current_user else None
    recipe = Recipe(
        user_id=user_id,
        title=payload.title,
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

