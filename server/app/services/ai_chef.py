import os
import json
import re
import time
import uuid
import hashlib
import asyncio
import httpx
from datetime import datetime, timedelta
from typing import List, Optional, Dict
from sqlalchemy.orm import Session
from app.models.entities import PantryItem, AIChefCache
from app.schemas.dto import AIChefResponse, AIChefRecipeIdea
from app.services.inbox_buffer import inbox_buffer

AGY_INFERENCE_URL = os.getenv("AGY_INFERENCE_URL", "http://agy-inference:8799/v1")
AGY_MODEL_NAME = os.getenv("AGY_MODEL_NAME", "default")
AGY_INTERNAL_KEY = os.getenv("AGY_INTERNAL_KEY", "")

# Индекс активных задач по ключу "user_id:pantry_hash" -> task_id
active_hash_tasks: Dict[str, str] = {}

# Лимит фоновых (упреждающих) генераций на пользователя в час
PREGEN_RATE_LIMIT_MAX = 20
PREGEN_RATE_LIMIT_WINDOW_SEC = 3600

# Пауза после последней мутации кладовой перед фоновой генерацией
PREGEN_DEBOUNCE_SEC = float(os.getenv("CHEF_PREGEN_DEBOUNCE_SEC", "45"))
AI_CHEF_CACHE_TTL_DAYS = 30
_pending_pregen: Dict[int, list] = {}
_pregen_timers: Dict[int, "asyncio.Task"] = {}


def chef_task_key(user_id: Optional[int], pantry_hash: str) -> str:
    """Единый ключ активной задачи генерации (пользователь + состав кладовой)."""
    return f"{user_id}:{pantry_hash}"


def _chef_cache_key(user_id: Optional[int], pantry_hash: str) -> str:
    """Ключ L1 RAM-кэша, изолированный по пользователю."""
    return f"chef_cache:{user_id}:{pantry_hash}"

def compute_pantry_hash(pantry_items: list) -> str:
    """Вычисляет стабильный SHA256 хэш состава продуктов в кладовой."""
    names = []
    for p in pantry_items:
        p_name = p.name if hasattr(p, "name") else p.get("name", "")
        p_qty = getattr(p, "quantity", None) if hasattr(p, "quantity") else p.get("quantity", None)
        if p_name and (p_qty is None or p_qty > 0):
            names.append(p_name.strip().casefold())
    if not names:
        return ""
    sorted_names = sorted(list(set(names)))
    raw_str = "|".join(sorted_names)
    return hashlib.sha256(raw_str.encode("utf-8")).hexdigest()

def get_cached_chef_advice(pantry_hash: str, db: Session, user_id: Optional[int] = None) -> Optional[AIChefResponse]:
    """
    Двухуровневый кэш (L1 RAM через inbox_buffer + L2 персистентный SQLite):
    1. Сначала мгновенная проверка в RAM (0 мс).
    2. При промахе — чтение из SQLite и прогрев RAM-кэша.
    """
    if not pantry_hash:
        return None

    # Уровень 1: In-memory RAM кэш (Redis-подобный), изолированный по пользователю
    ram_cached = inbox_buffer.get(_chef_cache_key(user_id, pantry_hash))
    if ram_cached:
        return ram_cached.model_copy(deep=True)

    # Уровень 2: SQLite персистентное хранилище
    try:
        query = db.query(AIChefCache).filter(AIChefCache.pantry_hash == pantry_hash)
        if user_id:
            entry = query.filter(AIChefCache.user_id == user_id).first()
            if not entry:
                entry = query.filter(AIChefCache.user_id.is_(None)).first()
        else:
            entry = query.first()

        if entry and entry.response_json:
            data = json.loads(entry.response_json)
            resp = AIChefResponse(**data)
            resp.status = "ready"
            resp.progress = 100
            resp.is_fallback = False
            # Прогреваем L1 RAM-кэш
            inbox_buffer.set(_chef_cache_key(user_id, pantry_hash), resp, ttl_sec=86400)
            return resp
    except Exception as e:
        print(f"[CACHE] Error retrieving cache for {pantry_hash}: {e}")
    return None

def save_cached_chef_advice(pantry_hash: str, response: AIChefResponse, db: Session, user_id: Optional[int] = None):
    """Сохранение ответа нейросети в L1 RAM (inbox_buffer) и L2 SQLite."""
    if not pantry_hash or response.is_fallback:
        return

    # Сохраняем в L1 RAM-кэш
    inbox_buffer.set(_chef_cache_key(user_id, pantry_hash), response, ttl_sec=86400)

    # Сохраняем в L2 SQLite
    try:
        existing = db.query(AIChefCache).filter(
            AIChefCache.pantry_hash == pantry_hash,
            AIChefCache.user_id == user_id
        ).first()
        json_data = response.model_dump_json()
        if existing:
            existing.response_json = json_data
            existing.created_at = datetime.utcnow()
        else:
            new_cache = AIChefCache(
                user_id=user_id,
                pantry_hash=pantry_hash,
                response_json=json_data,
                created_at=datetime.utcnow()
            )
            db.add(new_cache)
        cutoff = datetime.utcnow() - timedelta(days=AI_CHEF_CACHE_TTL_DAYS)
        db.query(AIChefCache).filter(
            AIChefCache.user_id == user_id,
            AIChefCache.created_at < cutoff
        ).delete(synchronize_session=False)
        db.commit()
    except Exception as e:
        db.rollback()
        print(f"[CACHE] Error saving cache for {pantry_hash}: {e}")

def get_task_state(task_id: str) -> Optional[dict]:
    """Возвращает статус задачи из in-memory хранилища inbox_buffer."""
    return inbox_buffer.get_task(task_id)

async def run_chef_generation_task(task_id: str, pantry_items: list, pantry_hash: str, user_id: Optional[int] = None):
    """Асинхронное выполнение генерации с сохранением состояния в inbox_buffer и рассылкой WebSocket."""
    try:
        initial_state = {
            "task_id": task_id,
            "user_id": user_id,
            "status": "processing",
            "stage": "Анализ запасов вашей кладовой...",
            "progress": 25,
            "result": None,
            "error": None,
            "pantry_hash": pantry_hash
        }
        inbox_buffer.set_task(task_id, initial_state)
        await inbox_buffer.broadcast_event(user_id, "CHEF_TASK_UPDATE", initial_state)

        await asyncio.sleep(0.4)
        inbox_buffer.update_task(task_id, stage="Нейросеть подбирает лучшие сочетания продуктов...", progress=55)
        await inbox_buffer.broadcast_event(user_id, "CHEF_TASK_UPDATE", {"task_id": task_id, "stage": "Нейросеть подбирает лучшие сочетания продуктов...", "progress": 55})

        # Запрос к нейросети
        result = await generate_chef_advice(pantry_items)

        inbox_buffer.update_task(task_id, stage="Финальное оформление рецептов и советов...", progress=85)
        await inbox_buffer.broadcast_event(user_id, "CHEF_TASK_UPDATE", {"task_id": task_id, "stage": "Финальное оформление рецептов и советов...", "progress": 85})

        # Сохранение в кэш при успешной генерации
        if not result.is_fallback and pantry_hash:
            from app.database import SessionLocal
            with SessionLocal() as db:
                save_cached_chef_advice(pantry_hash, result, db, user_id)

        inbox_buffer.update_task(task_id, status="ready", stage="Готово!", progress=100, result=result)
        await inbox_buffer.broadcast_event(user_id, "CHEF_TASK_READY", {"task_id": task_id, "result": result.model_dump()})
    except Exception as e:
        print(f"[TASK-ERROR] Task {task_id} failed: {e}")
        fallback = build_fallback_chef_advice(pantry_items)
        inbox_buffer.update_task(task_id, status="ready", stage="Готово (автономный режим)", progress=100, result=fallback, error=str(e))
        await inbox_buffer.broadcast_event(user_id, "CHEF_TASK_READY", {"task_id": task_id, "result": fallback.model_dump()})
    finally:
        if pantry_hash:
            task_key = chef_task_key(user_id, pantry_hash)
            if active_hash_tasks.get(task_key) == task_id:
                active_hash_tasks.pop(task_key, None)

async def trigger_pregenerate_chef_advice(user_id: Optional[int], pantry_items: list):
    """Упреждающая генерация рекомендаций в фоне при изменении продуктов в кладовой."""
    p_hash = compute_pantry_hash(pantry_items)
    if not p_hash:
        return

    # Быстрая проверка L1 RAM кэша
    if inbox_buffer.get(_chef_cache_key(user_id, p_hash)):
        return

    from app.database import SessionLocal
    with SessionLocal() as db:
        cached = get_cached_chef_advice(p_hash, db, user_id)
        if cached:
            return  # Уже есть готовый кэш для текущего состава

    task_key = chef_task_key(user_id, p_hash)
    # Если уже генерируется в данный момент — не дублируем
    if task_key in active_hash_tasks:
        return

    # Защита инференса от перебора мутаций кладовой (фоновые генерации)
    allowed, _ = inbox_buffer.check_rate_limit(
        f"ai_chef_pregeneration:{user_id}",
        PREGEN_RATE_LIMIT_MAX,
        PREGEN_RATE_LIMIT_WINDOW_SEC,
    )
    if not allowed:
        return

    task_id = str(uuid.uuid4())
    active_hash_tasks[task_key] = task_id
    asyncio.create_task(run_chef_generation_task(task_id, pantry_items, p_hash, user_id))


async def schedule_pregenerate_chef_advice(user_id: Optional[int], pantry_items: list):
    """Debounce: запускаем фоновую генерацию после паузы в изменениях кладовой."""
    if user_id is None:
        return
    _pending_pregen[user_id] = pantry_items
    existing = _pregen_timers.get(user_id)
    if existing and not existing.done():
        existing.cancel()
    _pregen_timers[user_id] = asyncio.create_task(_debounced_pregenerate(user_id))


async def _debounced_pregenerate(user_id: int):
    current = asyncio.current_task()
    try:
        await asyncio.sleep(PREGEN_DEBOUNCE_SEC)
        items = _pending_pregen.pop(user_id, None)
        if items is not None:
            await trigger_pregenerate_chef_advice(user_id, items)
    except asyncio.CancelledError:
        return
    finally:
        if _pregen_timers.get(user_id) is current:
            _pregen_timers.pop(user_id, None)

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
