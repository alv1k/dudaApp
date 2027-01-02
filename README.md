# 🥑 Duda App

Современная кроссплатформенная экосистема для продуктивности, быстрого сбора мыслей, контроля запасов и кулинарного планирования на базе **React Native 0.76**, интерактивных **виджетов рабочего стола Android** и бэкенда на **FastAPI** с интеграцией нейросети.

---

## 🌟 Ключевые возможности

### 1. 🎙️ Быстрый сбор и разбор входящих (Inbox Triage)
- Голосовой и текстовый ввод в 1 тап (виджет «Быстрый ввод» 2x1, экран буфера, веб-форма).
- Распределение заметок в один свайп или клик:
  - ➡️ В задачи («Сегодня», «Скоро», «1–6 месяцев»)
  - ➡️ В кладовую (пополнение запасов)
  - ➡️ В список покупок
  - ➡️ В рецепты

### 2. 📱 Android Home Screen Widgets
- **«Объединённый виджет Задачи + Покупки + Буфер»**:
  - Интерактивные вкладки прямо на виджете: `[ 📌 Все ]`, `[ 📅 Сегодня ]`, `[ 📥 Нераспред. ]`, `[ 🛒 Покупки ]`.
  - Вычёркивание дел и покупок в 1 клик без открытия приложения.
  - Deep Link переходы в нужные разделы приложения.
- **Автосинхронизация виджетов**: перерисовка всех виджетов при любых операциях.

### 3. 🤖 Нейрошеф Duda & Умная Кухня
- **Анализ запасов кладовой**: шеф-повар анализирует реальные продукты в наличии и предлагает персональные рецепты с пошаговыми инструкциями.
- **Интеграция с локальной нейросетью agy-inference**: прямое подключение через изолированную Docker-сеть `agy-net` с аутентификацией Zero-Trust (`X-Internal-Key`).
- **Двухуровневое кэширование**: L1 RAM (0 мс) + L2 SQLite по SHA-256 хэшу продуктов (`pantry_hash`).
- **Упреждающая пре-генерация**: при изменении продуктов рецепты рассчитываются в фоне заранее.
- **Связанная кулинарная книга**: проверка доступности ингредиентов («Могу приготовить прямо сейчас»), автосписание продуктов при готовке, отправка недостающего в список покупок.

### 4. ⚡ In-Memory Redis Store (`server/app/services/inbox_buffer.py`)
Встроенный высокопроизводительный RAM-менеджер:
- **Key-Value Store** с TTL (O(1)) и **Task State Store** для статусов асинхронных задач.
- **Async Event Queue (`asyncio.Queue`)** для фоновых задач пре-генерации AI.
- **WebSocket Pub/Sub** — тот самый канал мгновенной синхронизации телефона и десктопа.
- **RAM-дедупликация** заметок.

---

## 🏗️ Архитектура проекта

```
dudaApp/
├── mobile/                           # Мобильное приложение (React Native 0.76 + TS)
│   ├── android/                      # Нативный Android проект и AppWidgetProvider
│   └── src/
│       ├── api/
│       │   ├── client.ts             # Сетевой клиент, WebSocket, оффлайн-очередь
│       │   ├── storage.ts            # LocalStorage & SyncQueue
│       │   └── widgetSync.tsx        # Синхронизация Android виджетов
│       ├── utils/e2ee.ts             # Сквозное шифрование (ENC:v1, AES-256-GCM)
│       ├── components/
│       │   └── AuthModal.tsx         # Авторизация и профиль пользователя
│       ├── screens/
│       │   ├── KitchenScreen.tsx     # Кухня: Кладовая, Рецепты, AI Шеф
│       │   ├── InboxScreen.tsx       # Буфер входящих и голосовой сбор
│       │   ├── TasksScreen.tsx       # Задачи по горизонтам планирования
│       │   └── ShoppingScreen.tsx    # Список покупок для магазина
│       └── widgets/                  # Компоненты нативных виджетов Android
│
├── server/                           # Бэкенд (FastAPI + SQLAlchemy + Docker)
│   ├── app/
│   │   ├── main.py                   # Инициализация FastAPI, middleware, WS routes
│   │   ├── database.py               # SQLite WAL конфигурация, SessionLocal
│   │   ├── models/entities.py        # Модели данных (Task, InboxItem, PantryItem, ...)
│   │   ├── schemas/dto.py            # Pydantic v2 DTO схемы
│   │   ├── routers/
│   │   │   ├── auth.py               # Авторизация, JWT, синхронизация гостевых данных
│   │   │   ├── inbox.py              # Буфер входящих, WebSocket `/api/inbox/ws`
│   │   │   ├── pantry.py             # Кладовая, `/pantry/ai-suggest`
│   │   │   ├── recipes.py            # Каталог рецептов, калькуляция доступности
│   │   │   ├── shopping.py           # Список покупок
│   │   │   └── tasks.py              # Задачи
│   │   ├── services/
│   │   │   ├── inbox_buffer.py       # InMemoryRedisStore (L1 RAM, очередь, WebSocket Pub/Sub)
│   │   │   ├── ai_chef.py            # Интеграция с agy-inference, двухуровневый кэш
│   │   │   └── crypto.py             # Серверное шифрование полей (Fernet)
│   │   └── static/
│   │       └── index.html            # Веб-версия для десктопа (задачи, буфер, E2EE)
│   ├── Dockerfile
│   └── docker-compose.yml            # Сервис duda_api в сети agy-net
│
└── .github/workflows/
    ├── deploy-backend.yml            # CI/CD деплой сервера на VPS
    └── build-android.yml             # CI/CD сборка APK при пуше v1.0.x тега
```

---

## 🚀 Быстрый старт

### Бэкенд (Docker)
```bash
cd server
cp .env.example .env
docker compose up -d --build
```
Документация Swagger (dev): `http://localhost:8000/docs`; в production отключена по умолчанию (`ENABLE_DOCS=true`). Публичный HTTP :8020 закрыт — вход только через HTTPS `https://duda-tasks.tiinservice.online`.

### Веб-версия (десктоп)
Откройте в браузере адрес бэкенда — веб-клиент отдаётся как статика FastAPI (`server/app/static/index.html`). Войдите под тем же аккаунтом, что и на телефоне, — задачи синхронизируются в реальном времени.

### Мобильное приложение (Android)
```bash
cd mobile
npm install
npx react-native run-android
```

---

## 🔄 Git Workflow & Релизы
1. Все изменения разрабатываются в ветках `feature/*`, `fix/*`, `perf/*`, отведённых от `dev`.
2. Вливаются в `dev` через Pull Request.
3. Продакшен-релиз: мердж `dev` ➔ `main`.
4. Сборка нового APK: установка тега версии на ветке `main`:
   ```bash
   git tag v1.0.X
   git push origin v1.0.X
   ```
   GitHub Actions автоматически соберёт APK и опубликует релиз в GitHub Releases.
