"""Karmanjahni Auto OS — Main FastAPI Application."""

from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import get_settings
from app.database import SessionLocal, init_db
from app.routers import auth, hermes, inventory, plugins, pricing, public, sync, tracking
from app.seed import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    Path(settings.uploads_dir).mkdir(parents=True, exist_ok=True)
    init_db()
    with SessionLocal() as db:
        seed_database(db)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Karmanjahni Auto OS API",
        version="2.0.0",
        description="Agent-native automotive dealership, live maritime & Jamaica GPS tracking, Jamaica landed-cost pricing, and RBAC-gated Hermes AI operations backend.",
        lifespan=lifespan,
    )

    origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    uploads_path = Path(settings.uploads_dir)
    uploads_path.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=str(uploads_path)), name="uploads")

    app.include_router(public.router)
    app.include_router(auth.router)
    app.include_router(inventory.router)
    app.include_router(tracking.router)
    app.include_router(pricing.router)
    app.include_router(hermes.router)
    app.include_router(plugins.router)
    app.include_router(sync.router)

    @app.get("/api/health")
    def health():
        return {
            "status": "ok",
            "app": settings.app_name,
            "runtime": "local-desktop",
            "hermes_mode": "full-local",
            "version": "2.1.0",
        }

    # Serve built frontend SPA when available (single-port production deployment)
    frontend_dist = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
    if frontend_dist.exists():
        assets_dir = frontend_dist / "assets"
        art_dir = frontend_dist / "art"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")
        if art_dir.exists():
            app.mount("/art", StaticFiles(directory=str(art_dir)), name="art")

        @app.get("/{full_path:path}")
        def serve_spa(full_path: str):
            candidate = frontend_dist / full_path
            if full_path and candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(frontend_dist / "index.html")

    return app


app = create_app()
