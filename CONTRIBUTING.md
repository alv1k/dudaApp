# Правила разработки и рабочий процесс (Git Workflow)

Данный документ регламентирует правила ветвления, внесения изменений и выпуска релизов в проекте **Duda**.

---

## 1. Структура веток

| Ветка | Назначение | Доступ |
|---|---|---|
| **`main`** | **Production** — стабильная боевая версия. Публичный релиз, развернутый на VPS и доступный пользователям. | Прямые коммиты **запрещены**. Только Pull Request из `dev`. |
| **`dev`** | **Development / Staging** — основная интеграционная ветка. Сюда собираются все проверенные фичи и исправления перед релизом в `main`. | Изменения вносятся через Pull Request из рабочих веток. |
| **`feature/*`** | Ветки разработки нового функционала (например: `feature/voice-shortcuts`, `feature/dark-mode`). | Ответвляются от `dev`. |
| **`fix/*`** / **`bugfix/*`** | Ветки исправления ошибок (например: `fix/auth-timeout`, `fix/widget-tab-sync`). | Ответвляются от `dev`. |
| **`chore/*`** / **`refactor/*`** | Инфраструктурные изменения, рефакторинг, обновление зависимостей и документации. | Ответвляются от `dev`. |

---

## 2. Пошаговый алгоритм работы (Lifecycle)

```mermaid
gitGraph
   commit id: "init"
   branch dev
   checkout dev
   commit id: "dev-base"
   branch feature/login-page
   checkout feature/login-page
   commit id: "feat: add form"
   commit id: "feat: validate"
   checkout dev
   merge feature/login-page id: "PR into dev"
   checkout main
   merge dev id: "PR dev into main"
   commit id: "Tag v1.0.x (Release)"
```

### Шаг 1: Актуализация и создание рабочей ветки
Перед началом работы обязательно переключитесь на ветку `dev` и обновите её:
```bash
git checkout dev
git pull origin dev
```
Создайте тематическую ветку с префиксом `feature/`, `fix/` или `chore/`:
```bash
# Для новой функциональности:
git checkout -b feature/my-new-feature

# Для исправления ошибки:
git checkout -b fix/network-timeout
```

### Шаг 2: Внесение изменений и коммиты
- Пишите атомарные коммиты по стандарту Conventional Commits:
  - `feat(scope): краткое описание фичи`
  - `fix(scope): краткое описание исправления`
  - `refactor(scope): оптимизация без изменения логики`
  - `docs(scope): обновление документации`
- Перед фиксацией убедитесь, что TypeScript не содержит ошибок:
  ```bash
  cd mobile
  npx tsc --noEmit
  ```

### Шаг 3: Публикация ветки и Pull Request в `dev`
Отправьте рабочую ветку на GitHub:
```bash
git push -u origin feature/my-new-feature
```
На GitHub создайте **Pull Request**:
- **Base (куда)**: `dev`
- **Compare (откуда)**: `feature/my-new-feature`
- Проведите код-ревью / самопроверку и выполните Merge PR в `dev`.

### Шаг 4: Релиз изменений из `dev` в `main`
Когда в `dev` накоплены проверенные фичи, готовые к релизу:
1. Создайте **Pull Request**:
   - **Base**: `main`
   - **Compare**: `dev`
2. Выполните Merge PR в `main`.
3. При мердже в `main`:
   - Если были изменения в `server/`, автоматически запускается GitHub Actions и обновляет бэкенд на сервере.

### Шаг 5: Выпуск версии мобильного приложения (APK)
Для сборки нового APK приложения Duda установите Git-тег на ветку `main`:
```bash
git checkout main
git pull origin main
git tag v1.0.15
git push origin v1.0.15
```
GitHub Actions автоматически:
1. Соберёт оптимизированный `Duda-v1.0.15.apk`.
2. Создаст релиз в GitHub Releases.
3. Доставит файл на VPS (`http://91.132.161.112:8020/download/app.apk`).
4. Пришлёт уведомление в Telegram-чат команды со ссылкой на скачивание.

---

## 3. Золотые правила репозитория

1. ❌ **Никаких прямых пушей в `main`**: все изменения должны проходить через `dev`.
2. 🔄 **Все ветки ответвляются от `dev`** и вливаются обратно в `dev` через Pull Request.
3. 🧪 **Проверка типов обязательна**: перед коммитом в мобильной части всегда запускать `npx tsc --noEmit`.
4. 🧹 **Чистка веток**: удаляйте локальные и удалённые ветки фич после успешного вливания в `dev`.
