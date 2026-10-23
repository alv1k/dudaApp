import os
import json
import re
import httpx
from typing import List
from app.models.entities import PantryItem
from app.schemas.dto import AIChefResponse, AIChefRecipeIdea

AGY_INFERENCE_URL = os.getenv("AGY_INFERENCE_URL", "http://agy-inference:8799/v1")
AGY_MODEL_NAME = os.getenv("AGY_MODEL_NAME", "default")
AGY_INTERNAL_KEY = os.getenv("AGY_INTERNAL_KEY", "")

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
        "Твоя задача — проанализировать имеющиеся в кладовой продукты и предложить ровно 2 лучших практичных блюда, "
        "которые можно приготовить прямо сейчас с упором на эти продукты.\n\n"
        "КРИТИЧЕСКИЕ ПРАВИЛА:\n"
        "1. Предложи РОВНО 2 лучших блюда (не 3 и не 1).\n"
        "2. Каждый продукт из списка 'used_pantry_ingredients' ОБЯЗАТЕЛЬНО должен быть явно упомянут и приготовлен в 'instructions' и описан в 'description'!\n"
        "3. Никогда не включай продукт в 'used_pantry_ingredients', если он не используется в рецепте.\n"
        "4. Шаги рецепта пиши максимально лаконично: строго до 3 емких шагов по 1-2 понятных предложения каждый, без длинных абзацев и «воды».\n"
        "5. Если в кладовой есть фарш, капуста и картофель — предложи реальное блюдо (например, 'Домашнее рагу с фаршем и овощами'), где подробно описаны шаги для каждого продукта.\n\n"
        "ОТВЕТ ДОЛЖЕН БЫТЬ СТРОГО В ФОРМАТЕ JSON следующей структуры:\n"
        "{\n"
        '  "chef_greeting": "Короткое приветствие от шефа (1-2 предложения)",\n'
        '  "ideas": [\n'
        "    {\n"
        '      "title": "Название блюда",\n'
        '      "description": "Аппетитное краткое описание с упоминанием ключевых ингредиентов (1 предложение)",\n'
        '      "prep_time_minutes": 25,\n'
        '      "category": "main / soup / dessert / drinks / sauce",\n'
        '      "instructions": "Пошаговый лаконичный рецепт (строго до 3 емких шагов по 1-2 предложения, где используется каждый продукт из used_pantry_ingredients)",\n'
        '      "used_pantry_ingredients": ["Продукт 1", "Продукт 2"],\n'
        '      "missing_ingredients": ["Чего не хватает (если всё есть, оставить пустым)"]\n'
        "    }\n"
        "  ],\n"
        '  "general_shopping_tip": "Короткий совет, что выгодно докупить для разнообразия меню"\n'
        "}\n"
        "Не добавляй никакого пояснительного текста вне JSON."
    )

    user_prompt = f"В моей кладовой в наличии продукты: {products_str}. Что вкусного и быстрого можно приготовить?"

    endpoint = get_endpoint_url(AGY_INFERENCE_URL)

    # 1. Попытка запроса к контейнеру agy-inference
    try:
        headers = {"Content-Type": "application/json"}
        if AGY_INTERNAL_KEY:
            headers["X-Internal-Key"] = AGY_INTERNAL_KEY

        async with httpx.AsyncClient(timeout=35.0) as client:
            resp = await client.post(
                endpoint,
                headers=headers,
                json={
                    "model": AGY_MODEL_NAME,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt}
                    ],
                    "temperature": 0.7,
                    "max_tokens": 700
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
            else:
                print(f"[AGY-INFERENCE] Server responded with HTTP {resp.status_code}: {resp.text}")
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

    names = cleaned_items
    ideas: List[AIChefRecipeIdea] = []

    def find_items(patterns: List[str]) -> List[str]:
        res = []
        for n in names:
            n_low = n.lower()
            if any(re.search(pat, n_low, re.IGNORECASE) for pat in patterns):
                res.append(n)
        return res

    meat_items = find_items([r"фарш", r"мясо", r"говяд", r"свинин", r"куриц", r"цыпл", r"индейк", r"сосиск", r"колбас", r"ветчин"])
    potato_items = find_items([r"картоф"])
    cabbage_items = find_items([r"капуст"])
    pasta_items = find_items([r"макарон", r"паста", r"спагетт", r"лапш", r"вермишел"])
    rice_items = find_items([r"рис"])
    buckwheat_items = find_items([r"гречк"])
    dairy_items = find_items([r"молок", r"творог", r"сыр", r"яйц", r"сметан"])
    other_veggie_items = find_items([r"морков", r"лук", r"чеснок", r"помидор", r"томат", r"огур", r"перец", r"кабач", r"баклажан", r"гриб"])

    prime_meat = meat_items[0] if meat_items else None
    is_mince = bool(re.search(r"фарш", prime_meat, re.IGNORECASE)) if prime_meat else False
    meat_label = prime_meat.lower() if prime_meat else "мясо"

    # 1. Основное горячее блюдо
    if prime_meat and cabbage_items and potato_items:
        ideas.append(
            AIChefRecipeIdea(
                id="fb-stew-all",
                title="Домашнее рагу с фаршем и овощами" if is_mince else "Сытное рагу с мясом, картофелем и капустой",
                description=f"Ароматное горячее рагу из {meat_label}, молодой капусты и картофеля",
                prep_time_minutes=35,
                category="main",
                instructions=(
                    f"1. Очистите {potato_items[0].lower()} и нарежьте кубиками. {cabbage_items[0]} тонко нашинкуйте соломкой.\n"
                    f"2. В сотейнике разогрейте масло и обжарьте {meat_label} 6-8 минут, {'разбивая комочки лопаткой' if is_mince else 'до румяной корочки'}.\n"
                    f"3. Добавьте картофель и капусту, влейте 150 мл воды, посолите и тушите под крышкой 25-30 минут до мягкости овощей."
                ),
                used_pantry_ingredients=[prime_meat, cabbage_items[0], potato_items[0]],
                missing_ingredients=["Томатная паста", "Свежая зелень"]
            )
        )
    elif prime_meat and cabbage_items:
        ideas.append(
            AIChefRecipeIdea(
                id="fb-meat-cabbage",
                title="Сочная тушеная капуста с фаршем" if is_mince else "Тушеная капуста с мясом по-домашнему",
                description=f"Нежная капуста, тушенная с обжаренным {meat_label} и пряностями",
                prep_time_minutes=30,
                category="main",
                instructions=(
                    f"1. Тонко нашинкуйте {cabbage_items[0].lower()} и слегка помните руками с солью.\n"
                    f"2. Обжарьте {meat_label} на разогретой сковороде 7-8 минут.\n"
                    f"3. Добавьте капусту, влейте 50 мл воды и тушите под крышкой 20 минут до тающей мягкости."
                ),
                used_pantry_ingredients=[prime_meat, cabbage_items[0]],
                missing_ingredients=["Томатная паста", "Черный перец"]
            )
        )
    elif prime_meat and potato_items:
        ideas.append(
            AIChefRecipeIdea(
                id="fb-meat-potato",
                title="Жареный картофель с сочным фаршем" if is_mince else "Жареный картофель с мясом по-домашнему",
                description=f"Золотистый румяный картофель с ароматным {meat_label} и специями",
                prep_time_minutes=30,
                category="main",
                instructions=(
                    f"1. Очистите {potato_items[0].lower()} и нарежьте аккуратной соломкой.\n"
                    f"2. На сковороде обжарьте {meat_label} 6 минут до испарения сока.\n"
                    f"3. Добавьте картофель и жарьте на среднем огне 15-20 минут до золотистой корочки."
                ),
                used_pantry_ingredients=[prime_meat, potato_items[0]],
                missing_ingredients=["Чеснок", "Свежая зелень"]
            )
        )
    elif prime_meat and pasta_items:
        ideas.append(
            AIChefRecipeIdea(
                id="fb-meat-pasta",
                title="Макароны по-флотски" if is_mince else "Сытная паста с сочным мясом",
                description=f"Классическое горячее блюдо: горячие макароны с аппетитным {meat_label}",
                prep_time_minutes=25,
                category="main",
                instructions=(
                    f"1. Отварите {pasta_items[0].lower()} в кипящей подсоленной воде аль-денте.\n"
                    f"2. На сковороде с маслом обжарьте {meat_label} 8-10 минут до золотистого цвета.\n"
                    f"3. Переложите пасту к мясу, перемешайте и прогрейте вместе 2 минуты."
                ),
                used_pantry_ingredients=[prime_meat, pasta_items[0]],
                missing_ingredients=["Сливочное масло", "Черный перец"]
            )
        )
    elif prime_meat and rice_items:
        ideas.append(
            AIChefRecipeIdea(
                id="fb-meat-rice",
                title="Домашний плов с фаршем" if is_mince else "Ароматный плов с мясом по-домашнему",
                description=f"Рассыпчатый пряный рис с обжаренным {meat_label}",
                prep_time_minutes=35,
                category="main",
                instructions=(
                    f"1. Промойте {rice_items[0].lower()} в проточной воде.\n"
                    f"2. Обжарьте {meat_label} в сотейнике 8 минут.\n"
                    f"3. Засыпьте рис ровным слоем, залейте кипятком на 1.5 см выше крупы, посолите и томите 20 минут."
                ),
                used_pantry_ingredients=[prime_meat, rice_items[0]],
                missing_ingredients=["Морковь", "Чеснок"]
            )
        )
    elif prime_meat:
        ideas.append(
            AIChefRecipeIdea(
                id="fb-meat-solo",
                title="Сочные мясные котлеты по-домашнему" if is_mince else "Сочное мясное рагу в собственном соку",
                description=f"Аппетитное блюдо из {meat_label} с румяной корочкой",
                prep_time_minutes=25,
                category="main",
                instructions=(
                    f"1. Из {meat_label} сформируйте аккуратные котлетки, посолите и поперчите.\n2. Разогрейте сковороду с маслом.\n3. Обжарьте котлеты с двух сторон по 5-6 минут до готовности."
                    if is_mince else
                    f"1. Нарежьте {meat_label} порционными кусочками.\n2. Обжарьте на сильном огне 6-7 минут.\n3. Убавьте огонь, влейте 100 мл воды и тушите под крышкой 25 минут."
                ),
                used_pantry_ingredients=[prime_meat],
                missing_ingredients=["Специи для мяса", "Чеснок"]
            )
        )

    # 2. Второе блюдо (Овощи / Гарнир / Салат)
    if cabbage_items and potato_items and ideas and ideas[0].id != "fb-stew-all":
        ideas.append(
            AIChefRecipeIdea(
                id="fb-veg-stew",
                title="Овощное рагу из капусты и картофеля",
                description="Легкое и сытное горячее овощное блюдо",
                prep_time_minutes=25,
                category="main",
                instructions=(
                    f"1. Нарежьте {potato_items[0].lower()} кубиками, а {cabbage_items[0].lower()} нашинкуйте соломкой.\n"
                    f"2. Обжарьте картофель на сковороде 5 минут на растительном масле.\n"
                    f"3. Добавьте капусту, влейте 100 мл воды, посолите и тушите 20 минут до мягкости."
                ),
                used_pantry_ingredients=[potato_items[0], cabbage_items[0]],
                missing_ingredients=["Растительное масло", "Свежая зелень"]
            )
        )
    elif cabbage_items:
        ideas.append(
            AIChefRecipeIdea(
                id="fb-cabbage-salad",
                title="Хрустящий витаминный салат из капусты",
                description="Свежий и сочный салат с легкой кислинкой",
                prep_time_minutes=10,
                category="soup",
                instructions=(
                    f"1. Тонко нашинкуйте {cabbage_items[0].lower()} острым ножом.\n"
                    f"2. Посыпьте щепоткой соли и слегка помните руками 30 секунд до появления сока.\n"
                    f"3. Заправьте маслом или лимонным соком и подавайте к столу."
                ),
                used_pantry_ingredients=[cabbage_items[0]],
                missing_ingredients=["Растительное масло", "Свежий укроп"]
            )
        )
    elif potato_items and (not prime_meat or len(ideas) < 2):
        ideas.append(
            AIChefRecipeIdea(
                id="fb-potato-baked",
                title="Золотистый картофель по-деревенски со специями",
                description="Хрустящие дольки запеченного картофеля с пряным ароматом",
                prep_time_minutes=30,
                category="main",
                instructions=(
                    f"1. Вымойте {potato_items[0].lower()} и нарежьте аппетитными дольками.\n"
                    f"2. Перемешайте с 1-2 ложками масла, солью, паприкой и чесноком.\n"
                    f"3. Запекайте в духовке при 200°C 25-30 минут до хрустящей корочки."
                ),
                used_pantry_ingredients=[potato_items[0]],
                missing_ingredients=["Паприка", "Чеснок"]
            )
        )

    # 3. Молочное / Яйца
    if dairy_items:
        d_sub = [d.lower() for d in dairy_items[:2]]
        ideas.append(
            AIChefRecipeIdea(
                id="fb-dairy",
                title="Нежный омлет от Шефа с сыром",
                description="Быстрое воздушное блюдо для идеального завтрака",
                prep_time_minutes=15,
                category="dessert",
                instructions=(
                    f"1. Соедините {' и '.join(d_sub)} в миске и взбейте вилкой со щепоткой соли.\n"
                    f"2. Разогрейте сковороду со сливочным маслом.\n"
                    f"3. Вылейте смесь и готовьте на среднем огне 5-7 минут под крышкой."
                ),
                used_pantry_ingredients=dairy_items[:2],
                missing_ingredients=["Сливочное масло", "Свежая зелень"]
            )
        )

    # 4. Второе мясное, если было рагу из всех 3 ингредиентов
    if prime_meat and potato_items and len(ideas) == 1 and ideas[0].id == "fb-stew-all":
        ideas.append(
            AIChefRecipeIdea(
                id="fb-meat-potato-2",
                title="Жареный картофель с сочным фаршем" if is_mince else "Жареный картофель с мясом по-домашнему",
                description=f"Золотистый румяный картофель с ароматным {meat_label}",
                prep_time_minutes=30,
                category="main",
                instructions=(
                    f"1. Очистите {potato_items[0].lower()} и нарежьте соломкой.\n"
                    f"2. Обжарьте {meat_label} на сковороде 6 минут.\n"
                    f"3. Добавьте картофель и жарьте 15-20 минут до румяной корочки."
                ),
                used_pantry_ingredients=[prime_meat, potato_items[0]],
                missing_ingredients=["Чеснок", "Свежая зелень"]
            )
        )

    return AIChefResponse(
        chef_greeting=f"Привет! Я изучил ваши запасы ({len(names)} прод.). Вот что можно вкусно приготовить:",
        ideas=ideas,
        general_shopping_tip="Совет: добавьте в кладовую свежих овощей или специй для еще большего разнообразия рецептов!",
        is_fallback=True
    )
