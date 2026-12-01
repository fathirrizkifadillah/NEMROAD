"""FastAPI application entrypoint with lifecycle management, CORS, and static uploads."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import Settings, get_settings
from app.database import Base, build_session_factory, create_db_engine
from app.routers import analyses, analytics, detect, health
from app.services.inference import NemroadInferenceEngine


def create_app(settings_override: Settings | None = None) -> FastAPI:
    """Create configured FastAPI application instance (supports isolated test overrides)."""
    settings = settings_override or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        settings.uploads_dir.mkdir(parents=True, exist_ok=True)
        db_engine = create_db_engine(settings.database_url)
        Base.metadata.create_all(bind=db_engine)
        session_factory = build_session_factory(db_engine)

        inference_engine = NemroadInferenceEngine(
            model_dir=settings.model_dir,
            metrics_dir=settings.metrics_dir,
            default_conf=settings.default_conf_threshold,
            nms_iou=settings.nms_iou_threshold,
        )

        app.state.settings = settings
        app.state.db_engine = db_engine
        app.state.session_factory = session_factory
        app.state.engine = inference_engine

        try:
            yield
        finally:
            db_engine.dispose()

    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        description="Backend FastAPI untuk deteksi kerusakan jalan YOLO11 ONNX dan clustering pola K-Means/PCA.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    settings.uploads_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=str(settings.uploads_dir)), name="uploads")

    app.include_router(health.router)
    app.include_router(detect.router)
    app.include_router(analyses.router)
    app.include_router(analytics.router)

    return app


app = create_app()
