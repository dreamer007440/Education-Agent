from pathlib import Path
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes import router
from app.core.config import settings
from app.db.init_db import init_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)

generated_assets_dir = Path(__file__).resolve().parents[1] / "data" / "generated_assets"
generated_assets_dir.mkdir(parents=True, exist_ok=True)
app.mount("/assets/generated", StaticFiles(directory=str(generated_assets_dir)), name="generated-assets")

if settings.serve_frontend:
    frontend_dist_dir = Path(settings.frontend_dist_dir)
    if frontend_dist_dir.is_dir():
        app.mount("/", StaticFiles(directory=str(frontend_dist_dir), html=True), name="frontend")
