import secrets
import uuid
from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_db
from app.dependencies import get_current_user
from app.models import Order, Payment, PaymentStatus, User
from app.schemas import LavaPayWebhook, PaymentCreate, PaymentResponse

router = APIRouter(prefix="/payments", tags=["Payments (LavaPay)"])


@router.post("/", response_model=PaymentResponse, status_code=status.HTTP_201_CREATED)
async def create_payment(
    payment_in: PaymentCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    order = await db.get(Order, payment_in.order_id)
    if not order or order.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Заказ не найден")

    if order.status != "created":
        raise HTTPException(
            status_code=400,
            detail=f"Нельзя оплатить заказ со статусом '{order.status}'",
        )

    existing_res = await db.execute(
        select(Payment).where(
            Payment.order_id == order.id,
            Payment.status == PaymentStatus.PENDING.value,
        )
    )
    existing_payment = existing_res.scalar_one_or_none()
    if existing_payment:
        return existing_payment

    payment = Payment(
        order_id=order.id,
        amount=order.total_price,
        status=PaymentStatus.PENDING.value,
        external_id=f"lp_{uuid.uuid4().hex[:12]}",
    )
    db.add(payment)
    await db.commit()
    await db.refresh(payment)
    return payment


@router.post("/webhook")
async def lavapay_webhook(
    payload: LavaPayWebhook,
    x_webhook_secret: str = Header(..., alias="X-Webhook-Secret"),
    db: AsyncSession = Depends(get_db),
):
    if not secrets.compare_digest(x_webhook_secret, settings.LAVAPAY_WEBHOOK_SECRET):
        raise HTTPException(status_code=403, detail="Неверный секретный ключ вебхука")

    res = await db.execute(
        select(Payment).where(Payment.external_id == payload.external_id)
    )
    payment = res.scalar_one_or_none()
    if not payment:
        raise HTTPException(status_code=404, detail="Транзакция не найдена")

    if payment.status != PaymentStatus.PENDING.value:
        return {"detail": "Транзакция уже обработана", "status": payment.status}

    payment.status = payload.status
    if payload.status == PaymentStatus.SUCCEEDED.value:
        order = await db.get(Order, payment.order_id)
        if order and order.status == "created":
            order.status = "paid"

    await db.commit()
    return {"detail": "OK", "payment_status": payment.status}
