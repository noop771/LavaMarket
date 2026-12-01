# 🌋 LavaMarket — Full-Stack сервис доставки еды

Асинхронное веб-приложение для заказа еды (пицца, роллы, закуски, напитки) с корзиной, жизненным циклом заказов, интеграцией платёжного шлюза **LavaPay** (через вебхуки) и панелью администратора.

---

## 🚀 Основной функционал

* **Аутентификация и роли (RBAC):** регистрация, вход по JWT-токенам, разделение прав на покупателя и администратора (`is_admin`).
* **Каталог и медиа:** фильтрация блюд по категориям, контроль остатков на складе в реальном времени, загрузка изображений блюд.
* **Корзина и заказы:** добавление/изменение позиций, оформление заказа с автоматическим резервированием остатков и возвратом товара на склад при отмене.
* **Платёжный шлюз LavaPay (Sandbox):**
  * Создание платёжной сессии и интерактивное окно оплаты тестовой картой.
  * Обработка асинхронных вебхуков от платёжного провайдера (`succeeded` / `failed`) с автоматическим переводом заказа в статус `paid`.
* **Панель администратора и диспетчера:**
  * CRUD-управление меню (создание, редактирование, скрытие блюд).
  * Мониторинг входящих заказов и управление статусами (`paid` ➔ `cooking` ➔ `delivered` / `cancelled`) с бизнес-валидацией (запрет передачи неоплаченного заказа на кухню).

---

## 🛠 Технологический стек

* **Backend:** Python 3.12, FastAPI, Pydantic v2
* **База данных и ORM:** PostgreSQL, SQLAlchemy 2.0 (Async), `asyncpg`, Alembic
* **Безопасность:** JWT (`python-jose` / `PyJWT`), хеширование паролей (`passlib[bcrypt]`)
* **Frontend:** Vanilla JS (ES6+), HTML5, CSS3 (адаптивный SPA без сторонних фреймворков)
* **Инфраструктура и тесты:** Docker, Docker Compose, Pytest, `httpx` (интеграционные тесты на реальной PostgreSQL)

---

## 🏗 Архитектура проекта

```text
LavaMarket/
├── app/
│   ├── routers/          # Эндпоинты API (auth, products, cart, orders, payments)
│   ├── static/           # Фронтенд (index.html, styles.css, app.js) и загрузки
│   ├── models.py         # SQLAlchemy-модели (User, Product, CartItem, Order, Payment)
│   ├── schemas.py        # Pydantic-схемы валидации запросов и ответов
│   ├── dependencies.py   # Зависимости FastAPI (проверка JWT и прав администратора)
│   ├── security.py       # Генерация токенов и хеширование паролей
│   ├── db.py             # Подключение к асинхронной сессии БД
│   └── main.py           # Точка входа приложения и подключение роутеров
├── alembic/              # Миграции базы данных
├── tests/                # Интеграционные тесты полного цикла API и вебхуков
├── docker-compose.yml    # Оркестрация сервисов web и db
├── Dockerfile            # Сборка образа приложения
└── requirements.txt      # Зависимости Python
```

---

## ⚙️ Быстрый запуск через Docker

1. **Клонируйте репозиторий и перейдите в папку проекта:**
   ```bash
   git clone https://github.com<ваш-ник>/LavaMarket.git
   cd LavaMarket
   ```

2. **Создайте файл `.env` в корне проекта:**
   ```env
   POSTGRES_USER=postgres
   POSTGRES_PASSWORD=postgres
   POSTGRES_DB=lavamarket
   DATABASE_URL=postgresql+asyncpg://postgres:postgres@db:5432/lavamarket
   SECRET_KEY=your_super_secret_jwt_key
   ALGORITHM=HS256
   ACCESS_TOKEN_EXPIRE_MINUTES=60
   ```

3. **Запустите контейнеры и примените миграции:**
   ```bash
   docker compose up -d --build
   docker compose exec web alembic upgrade head
   ```

4. **Откройте приложение:**
   * Веб-интерфейс: `http://localhost:8000`
   * Интерактивная документация Swagger UI: `http://localhost:8000/docs`

---

## 🧪 Запуск тестов

Интеграционные тесты проверяют регистрацию, защиту админ-маршрутов, оформление заказа, списание остатков и обработку вебхука оплаты на изолированной базе `lavamarket_test`:

```bash
docker compose exec db psql -U postgres -c "CREATE DATABASE lavamarket_test;"
pytest -v
```
