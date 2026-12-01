from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Product, User
from app.config import settings


async def test_register_and_login(client: AsyncClient):
    #Регистрация пользователя
    reg_res = await client.post(
        "/auth/register",
        json={"email": "buyer@lava.ru", "password": "strongpassword"},
    )
    assert reg_res.status_code == 201
    assert reg_res.json()["email"] == "buyer@lava.ru"

    # Логин и проверка
    login_res = await client.post(
        "/auth/login",
        data={"username": "buyer@lava.ru", "password": "strongpassword"},
    )
    assert login_res.status_code == 200
    assert "access_token" in login_res.json()


async def test_product_permissions(client: AsyncClient, db_session: AsyncSession):
    # Создание пользователя и логин
    await client.post(
        "/auth/register",
        json={"email": "user@lava.ru", "password": "strongpassword"},
    )
    login_res = await client.post(
        "/auth/login",
        data={"username": "user@lava.ru", "password": "strongpassword"},
    )
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    forbidden_res = await client.post(
        "/products/",
        json={"name": "Маргарита", "price": 500, "stock_quantity": 10},
        headers=headers,
    )
    assert forbidden_res.status_code == 403

    # Права админа в тестовой бд
    result = await db_session.execute(select(User).where(User.email == "user@lava.ru"))
    user = result.scalars().first()
    user.is_admin = True
    await db_session.commit()

    ok_res = await client.post(
        "/products/",
        json={"name": "Маргарита", "price": 500, "stock_quantity": 10},
        headers=headers,
    )
    assert ok_res.status_code == 201
    assert ok_res.json()["name"] == "Маргарита"


async def test_full_order_flow(client: AsyncClient, db_session: AsyncSession):
    pizza = Product(name="Дьябло", price=800, stock_quantity=10)
    db_session.add(pizza)
    await db_session.commit()
    await db_session.refresh(pizza)

    # Регистрация покупателя и получение токена
    await client.post(
        "/auth/register",
        json={"email": "hungry@lava.ru", "password": "strongpassword"},
    )
    login_res = await client.post(
        "/auth/login",
        data={"username": "hungry@lava.ru", "password": "strongpassword"},
    )
    headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

    cart_res = await client.post(
        "/cart/items",
        json={"product_id": pizza.id, "quantity": 3},
        headers=headers,
    )
    assert cart_res.status_code == 201

    # Оформление заказа
    order_res = await client.post("/orders/", headers=headers)
    assert order_res.status_code == 201
    order_data = order_res.json()
    assert order_data["total_price"] == 2400.0
    assert len(order_data["items"]) == 1

    # Проверка корзины
    empty_cart = await client.get("/cart/", headers=headers)
    assert empty_cart.json() == []

    product_res = await client.get(f"/products/{pizza.id}")
    assert product_res.json()["stock_quantity"] == 7

async def test_lavapay_payment_and_webhook_flow(
    client: AsyncClient, db_session: AsyncSession
):
    # Регистрируем покупателя и админа
    await client.post(
        "/auth/register", json={"email": "pay_buyer@lava.ru", "password": "strongpassword"}
    )
    await client.post(
        "/auth/register", json={"email": "pay_admin@lava.ru", "password": "strongpassword"}
    )

    admin = await db_session.scalar(
        select(User).where(User.email == "pay_admin@lava.ru")
    )
    admin.is_admin = True
    await db_session.commit()

    buyer_token = (
        await client.post(
            "/auth/login",
            data={"username": "pay_buyer@lava.ru", "password": "strongpassword"},
        )
    ).json()["access_token"]
    admin_token = (
        await client.post(
            "/auth/login",
            data={"username": "pay_admin@lava.ru", "password": "strongpassword"},
        )
    ).json()["access_token"]

    buyer_headers = {"Authorization": f"Bearer {buyer_token}"}
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    # Админ создаёт товар, покупатель оформляет заказ
    prod = (
        await client.post(
            "/products/",
            json={
                "name": "Лава Ролл",
                "category": "rolls",
                "price": 600,
                "stock_quantity": 10,
            },
            headers=admin_headers,
        )
    ).json()

    await client.post(
        "/cart/items",
        json={"product_id": prod["id"], "quantity": 2},
        headers=buyer_headers,
    )
    order = (await client.post("/orders/", headers=buyer_headers)).json()
    assert order["status"] == "created"
    assert float(order["total_price"]) == 1200.0

    # Создаём счёт в LavaPay и проверяем идемпотентность (защиту от дублей)
    pay1 = await client.post(
        "/payments/", json={"order_id": order["id"]}, headers=buyer_headers
    )
    assert pay1.status_code == 201
    pay_data = pay1.json()
    assert float(pay_data["amount"]) == 1200.0
    assert pay_data["status"] == "pending"

    pay2 = await client.post(
        "/payments/", json={"order_id": order["id"]}, headers=buyer_headers
    )
    assert pay2.json()["external_id"] == pay_data["external_id"]

    # Попытка подделать вебхук с неверным ключом -> 403 Forbidden
    bad_webhook = await client.post(
        "/payments/webhook",
        json={"external_id": pay_data["external_id"], "status": "succeeded"},
        headers={"X-Webhook-Secret": "fake-secret"},
    )
    assert bad_webhook.status_code == 403

    # Настоящий вебхук от шлюза -> 200 OK и смена статуса заказа на 'paid'
    good_webhook = await client.post(
        "/payments/webhook",
        json={"external_id": pay_data["external_id"], "status": "succeeded"},
        headers={"X-Webhook-Secret": settings.LAVAPAY_WEBHOOK_SECRET},
    )
    assert good_webhook.status_code == 200
    assert good_webhook.json()["payment_status"] == "succeeded"

    # Проверяем, что заказ стал оплаченным и повторно оплатить его нельзя
    orders_list = (await client.get("/orders/", headers=buyer_headers)).json()
    paid_order = next(o for o in orders_list if o["id"] == order["id"])
    assert paid_order["status"] == "paid"

    retry_pay = await client.post(
        "/payments/", json={"order_id": order["id"]}, headers=buyer_headers
    )
    assert retry_pay.status_code == 400
