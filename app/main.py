from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.routers import auth, products, cart, orders, payments
from pathlib import Path
from fastapi.staticfiles import StaticFiles

app = FastAPI(title="LavaMarket API", version="0.1.0")

app.include_router(auth.router)
app.include_router(products.router)
app.include_router(cart.router)
app.include_router(orders.router)
app.include_router(payments.router)

images_dir = Path("/data/images") if Path("/data").exists() else Path("app/static/images")
images_dir.mkdir(parents=True, exist_ok=True)

app.mount("/static/images", StaticFiles(directory=str(images_dir)), name="product_images")
app.mount("/static", StaticFiles(directory="app/static"), name="static")

@app.get("/")
async def root():
    return FileResponse("app/static/index.html")