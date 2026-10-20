import os
import json
import re
import httpx
from typing import List
from app.models.entities import PantryItem
from app.schemas.dto import AIChefResponse, AIChefRecipeIdea

AGY_INFERENCE_URL = os.getenv("AGY_INFERENCE_URL", "http://host.docker.internal:8000/v1")
AGY_MODEL_NAME = os.getenv("AGY_MODEL_NAME", "default")

def get_endpoint_url(base: str) -> str:
    url = base.rstrip("/")
    if not url.endswith("/chat/completions"):
        url = f"{url}/chat/completions"
    return url

async def generate_chef_advice(pantry_items: list) -> AIChefResponse:
    available = []
    for p in pantry_items:
        p_name = p.name if hasattr(p, "name") else p.get("name", "")
        p_qty = getattr(p, "quantity", None)
        p_unit = getattr(p, "unit", "шт")
        if p_qty is not None:
            if p_qty > 0:
                available.append(f"{p_name} ({p_qty} {p_unit})")
        else:
            available.append(f"{p_name} ({p_unit})")

    if not available:
        return AIChefResponse(
            chef_greeting="Ваша кладовая сейчас пуста! Добавьте продукты в запасы, и я сразу подскажу вкусные рецепты.",
            ideas=[],
            general_shopping_tip="Загляните в список покупок, чтобы пополнить запасы кладовой.",
            is_fallback=True
        )

    products_str = ", ".join(available)
    system_prompt = (
        "Ты профессиональный шеф-повар и дружелюбный ассистент приложения Duda. "
        "Твоя задача — проанализировать имеющиеся в кладовой продукты и предложить 2-3 практичных блюда, "
        "которые можно приготовить прямо сейчас с упором на эти продукты.\n\n"
        "ОТВЕТ ДОЛЖЕН БЫТЬ СТРОГО В ФОРМАТЕ JSON следующей структуры:\n"
        "{\n"
        '  "chef_greeting": "Короткое приветствие от шефа (1-2 предложения)",\n'
        '  "ideas": [\n'
        "    {\n"
        '      "title": "Название блюда",\n'
        '      "description": "Аппетитное описание (1 предложение)",\n'
        '      "prep_time_minutes": 25,\n'
        '      "category": "main / soup / dessert / drinks / sauce",\n'
        '      "instructions": "Пошаговый рецепт (3-4 понятных шага)",\n'
        '      "used_pantry_ingredients": ["Продукт 1", "Продукт 2"],\n'
        '      "missing_ingredients": ["Чего не хватает (если всё есть, оставить пустым)"]\n'
        "    }\n"
        "  ],\n"
        '  "general_shopping_tip": "Полезный совет, что выгодно докупить для разнообразия меню"\n'
        "}\n"
        "Не добавляй никакого пояснительного текста вне JSON."
    )

    user_prompt = f"В моей кладовой в наличии продукты: {products_str}. Что вкусного и быстрого можно приготовить?"

    endpoint = get_endpoint_url(AGY_INFERENCE_URL)

    # 1. Попытка запроса к контейнеру agy-inference
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                endpoint,
                headers={"Content-Type": "application/json"},
                json={
                    "model": AGY_MODEL_NAME,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt}
                    ],
                    "temperature": 0.7,
                    "max_tokens": 1200
                }
            )

            if resp.status_code == 200:
                data = resp.json()
                content = data.get("choices", [{}])[0].get("message", {}).get("content", "").strip()

                # Извлекаем JSON если модель обернула его в markdown ```json ... ```
                json_match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", content)
                json_str = json_match.group(1) if json_match else content

                parsed = json.loads(json_str)
                ideas = [
                    AIChefRecipeIdea(
                        id=str(idx + 1),
                        title=idea.get("title", f"Блюдо #{idx+1}"),
                        description=idea.get("description", ""),
                        prep_time_minutes=int(idea.get("prep_time_minutes", 25)),
                        category=idea.get("category", "main"),
                        instructions=idea.get("instructions", ""),
                        used_pantry_ingredients=idea.get("used_pantry_ingredients", []),
                        missing_ingredients=idea.get("missing_ingredients", [])
                    )
                    for idx, idea in enumerate(parsed.get("ideas", []))
                ]

                if ideas:
                    return AIChefResponse(
                        chef_greeting=parsed.get("chef_greeting", "Привет! Вот отличные варианты из ваших запасов:"),
                        ideas=ideas,
                        general_shopping_tip=parsed.get("general_shopping_tip"),
                        is_fallback=False
                    )
    except Exception as e:
        print(f"[AGY-INFERENCE] Error contacting {endpoint}: {e}")

    # 2. Умный локальный fallback генератор (если нейросеть оффлайн или запускается)
    return build_fallback_chef_advice(pantry_items)


def build_fallback_chef_advice(pantry_items: list) -> AIChefResponse:
    """Умный резервный шеф-повар на основе сопоставления продуктов кладовой."""
    cleaned_items = []
    for p in pantry_items:
        p_name = p.name if hasattr(p, "name") else p.get("name", "")
        p_qty = getattr(p, "quantity", None)
        if p_qty is None or p_qty > 0:
            cleaned_items.append(p_name.strip())

    all_names_str = " ".join([n.lower() for n in cleaned_items])

    ideas: List[AIChefRecipeIdea] = []

    # Правило 1: Крупы + Мясо/Фарш/Птица
    has_meat = any(w in all_names_str for w in ["фарш", "мясо", "говяд", "свинин", "куриц", "филе"])
    has_grains = any(w in all_names_str for w in ["рис", "гречк", "макарон", "паста", "булгур", "пшено"])
    if has_meat and has_grains:
        used = [n for n in cleaned_items if any(w in n.lower() for w in ["фарш", "мясо", "рис", "гречк", "макарон"])]
        ideas.append(
            AIChefRecipeIdea(
                id="fb-1",
                title="Сытный горячий обед по-домашнему",
                description="Классическое горячее блюдо из мясной основы и сытного гарнира",
                prep_time_minutes=35,
                category="main",
                instructions="1. Обжарьте мясо/фарш на среднем огне до румяной корочки.\n2. Отварите гарнир в подсоленной воде.\n3. Соедините ингредиенты, добавьте любимые специи и потушите 5 минут.",
                used_pantry_ingredients=used[:3] if used else cleaned_items[:2],
                missing_ingredients=["Свежая зелень", "Сливочное масло"]
            )
        )

    # Правило 2: Молочные / Яйца / Творог
    has_dairy = any(w in all_names_str for w in ["молок", "творог", "сыр", "яйц", "масло"])
    if has_dairy:
        used = [n for n in cleaned_items if any(w in n.lower() for w in ["молок", "творог", "сыр", "яйц"])]
        ideas.append(
            AIChefRecipeIdea(
                id="fb-2",
                title="Нежный завтрак от Шефа",
                description="Быстрое белковое блюдо из молочных запасов вашей кладовой",
                prep_time_minutes=15,
                category="dessert",
                instructions="1. Взбейте основу вилкой с щепоткой соли или сахара.\n2. Выложите на разогретую сковороду.\n3. Готовьте под крышкой на медленном огне до золотистой корочки.",
                used_pantry_ingredients=used[:3] if used else cleaned_items[:2],
                missing_ingredients=[]
            )
        )

    # Правило 3: Универсальный салат или гарнир
    ideas.append(
        AIChefRecipeIdea(
            id="fb-3",
            title="Быстрое блюдо из кладовой Duda",
            description="Простое и сбалансированное блюдо из продуктов под рукой",
            prep_time_minutes=20,
            category="main",
            instructions="1. Проверьте ингредиенты и нарежьте порционными кусочками.\n2. Припустите на сковороде или отварите.\n3. Подавайте горячим со специями и зеленью.",
            used_pantry_ingredients=cleaned_items[:3] if cleaned_items else ["Продукты кладовой"],
            missing_ingredients=["Пряные травы"]
        )
    )

    return AIChefResponse(
        chef_greeting="Привет! Я изучил ваши запасы в кладовой. Вот что получится приготовить быстрее и вкуснее всего:",
        ideas=ideas,
        general_shopping_tip="Добавьте свежих овощей или чеснока в список покупок, чтобы сделать вкус ещё богаче!",
        is_fallback=True
    )
