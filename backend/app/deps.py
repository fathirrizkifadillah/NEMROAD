"""Shared FastAPI dependencies and ORM-to-schema serialization helpers."""

from __future__ import annotations

from collections.abc import Generator
from datetime import timezone

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.config import Settings
from app.db_models import AnalysisEntity
from app.schemas import AnalysisRecord, ClusterAssignment, DamageClassCode, DetectionBox
from app.services.inference import NemroadInferenceEngine


def get_app_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_inference_engine(request: Request) -> NemroadInferenceEngine:
    return request.app.state.engine


def get_db(request: Request) -> Generator[Session, None, None]:
    session_factory = request.app.state.session_factory
    db = session_factory()
    try:
        yield db
    finally:
        db.close()


def build_image_url(stored_filename: str, request: Request, settings: Settings) -> str:
    base = settings.public_base_url or str(request.base_url).rstrip("/")
    return f"{base}/uploads/{stored_filename}"


def serialize_analysis(entity: AnalysisEntity, request: Request, settings: Settings) -> AnalysisRecord:
    created = entity.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)

    raw_counts = entity.class_counts_json or {}
    class_counts: dict[DamageClassCode, int] = {
        "D00": int(raw_counts.get("D00", 0)),
        "D10": int(raw_counts.get("D10", 0)),
        "D20": int(raw_counts.get("D20", 0)),
        "D40": int(raw_counts.get("D40", 0)),
    }
    detections = [DetectionBox.model_validate(item) for item in (entity.detections_json or [])]
    pca_coords = (
        (float(entity.pca_x), float(entity.pca_y))
        if entity.pca_x is not None and entity.pca_y is not None
        else None
    )

    return AnalysisRecord(
        id=entity.id,
        createdAt=created.isoformat(),
        source="camera" if entity.source == "camera" else "upload",
        filename=entity.filename,
        imageWidth=entity.image_width,
        imageHeight=entity.image_height,
        imageUrl=build_image_url(entity.stored_filename, request, settings),
        inferenceMs=entity.inference_ms,
        confThresholdUsed=entity.conf_threshold_used,
        detections=detections,
        classCounts=class_counts,
        totalDamageAreaPercent=entity.total_damage_area_percent,
        meanConfidence=entity.mean_confidence,
        cluster=ClusterAssignment(
            status="no_damage" if entity.cluster_status == "no_damage" else "clustered",
            clusterId=entity.cluster_id,
            clusterLabel=entity.cluster_label,
            pcaCoords=pca_coords,
        ),
        origin="local_preview_no_backend" if entity.origin == "local_preview_no_backend" else "fastapi_ai",
    )


DbSessionDep = Depends(get_db)
EngineDep = Depends(get_inference_engine)
SettingsDep = Depends(get_app_settings)
