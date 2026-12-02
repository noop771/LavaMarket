from fastapi import APIRouter, Depends,HTTPException, status, File, UploadFile
from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession
import shutil
import uuid
from pathlib import Path

from app.models import CartItem
from app.dependencies import get_current_user, get_current_admin
from app.db import get_db
from app.models import Product, User
from app.schemas import ProductCreate, ProductResponse, ProductUpdate

router = APIRouter(prefix="/products", tags=["products"])


@router.get("/", response_model=list[ProductResponse])
async def get_products(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Product).where(Product.is_active == True))
    products = result.scalars().all()
    return products

@router.post("/", response_model=ProductResponse, status_code=status.HTTP_201_CREATED)
async def create_product(
    product_in: ProductCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_admin)
):
    product = Product(**product_in.model_dump())
    db.add(product)
    await db.commit()
    await db.refresh(product)
    return product

@router.get("/{product_id}", response_model=ProductResponse)
async def get_product(
    product_id: int,
    db: AsyncSession = Depends(get_db)
):
    product = await db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Product not found")
    return product

@router.patch("/{product_id}", response_model=ProductResponse)
async def update_product(
    product_id: int,
    product_in: ProductUpdate,
    db: AsyncSession = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    product = await db.get(Product, product_id)
    if product is None or not product.is_active:
        raise HTTPException(status_code=404, detail="Product not found")

    update_data = product_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(product, field, value)

    await db.commit()
    await db.refresh(product)
    return product

@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_product(
    product_id: int,
    db: AsyncSession = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    product = await db.get(Product, product_id)
    if product is None or not product.is_active:
        raise HTTPException(status_code=404, detail="Product not found")

    await db.execute(delete(CartItem).where(CartItem.product_id == product_id))

    old_url = product.image_url
    product.is_active = False
    product.image_url = None
    await db.commit()

    if old_url:
        in_use = await db.scalar(
            select(Product.id).where(Product.image_url == old_url, Product.is_active == True).limit(1)
        )
        if not in_use:
            _remove_image_file(old_url)

IMAGES_DIR = Path("/data/images") if Path("/data").exists() else Path("app/static/images")

def _remove_image_file(image_url: str | None) -> None:
    if not image_url or not image_url.startswith("/static/images/prod_"):
        return
    file_path = IMAGES_DIR / Path(image_url).name
    file_path.unlink(missing_ok=True)


@router.post("/{product_id}/image", response_model=ProductResponse)
async def upload_product_image(
    product_id: int,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    current_admin: User = Depends(get_current_admin),
):
    product = await db.get(Product, product_id)
    if product is None or not product.is_active:
        raise HTTPException(status_code=404, detail="Product not found")

    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Можно загружать только картинки")

    IMAGES_DIR.mkdir(parents=True, exist_ok=True)
    ext = Path(file.filename).suffix or ".webp"
    filename = f"prod_{product_id}_{uuid.uuid4().hex[:8]}{ext}"
    file_path = IMAGES_DIR / filename

    with file_path.open("wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    old_url = product.image_url
    product.image_url = f"/static/images/{filename}"
    await db.commit()
    await db.refresh(product)

    if old_url and old_url != product.image_url:
        in_use = await db.scalar(
            select(Product.id).where(Product.image_url == old_url, Product.is_active == True).limit(1)
        )
        if not in_use:
            _remove_image_file(old_url)
    return product

@router.get("/images/library", response_model=list[str])
async def list_uploaded_images(
    current_admin: User = Depends(get_current_admin),
):
    if not IMAGES_DIR.exists():
        return []
    files = sorted(IMAGES_DIR.glob("prod_*"), key=lambda p: p.stat().st_mtime, reverse=True)
    return [f"/static/images/{f.name}" for f in files]
