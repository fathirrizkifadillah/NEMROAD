"""Health check router."""

from __future__ import annotations

from fastapi import APIRouter, Request

from app.deps import EngineDep
from app.schemas import HealthResponse
from app.services.inference import NemroadInferenceEngine

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health_check(
    request: Request,
    engine: NemroadInferenceEngine = EngineDep,
) -> HealthResponse:
    db_engine = request.app.state.db_engine
    dialect = getattr(db_engine.dialect, "name", "unknown")
    overall_status = "ok" if (engine.model_loaded and engine.clustering_loaded) else "degraded"
    return HealthResponse(
        status=overall_status,
        model_loaded=engine.model_loaded,
        clustering_loaded=engine.clustering_loaded,
        database_dialect=dialect,
        model_name=engine.model_name,
        imgsz=engine.imgsz,
    )
