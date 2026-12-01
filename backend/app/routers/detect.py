"""Detection & clustering inference router (`POST /api/detect`)."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session

from app.config import Settings
from app.db_models import AnalysisEntity
from app.deps import DbSessionDep, EngineDep, SettingsDep, serialize_analysis
from app.schemas import AnalysisRecord, DamageClassCode, InputSourceType
from app.services.inference import CLASS_CODES, NemroadInferenceEngine
from app.services.storage import read_and_validate_image, save_uploaded_image

router = APIRouter(prefix="/api", tags=["detection"])


@router.post("/detect", response_model=AnalysisRecord, status_code=status.HTTP_201_CREATED)
async def detect_road_damage(
    request: Request,
    file: UploadFile = File(...),
    source: InputSourceType = Form("upload"),
    conf_threshold: float | None = Form(None),
    db: Session = DbSessionDep,
    engine: NemroadInferenceEngine = EngineDep,
    settings: Settings = SettingsDep,
) -> AnalysisRecord:
    if not engine.model_loaded:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Model ONNX belum dimuat pada server.",
        )

    effective_conf = engine.default_conf
    if conf_threshold is not None:
        if not (0.05 <= conf_threshold <= 0.95):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="conf_threshold harus di antara 0.05 dan 0.95.",
            )
        effective_conf = float(conf_threshold)

    bgr, orig_w, orig_h, normalized_bytes, ext = await read_and_validate_image(
        file, max_bytes=settings.max_upload_bytes
    )

    detections, inference_ms = engine.detect_image(bgr, conf_threshold=effective_conf)
    cluster = engine.assign_cluster(detections)

    class_counts: dict[DamageClassCode, int] = {
        code: sum(1 for d in detections if d.classCode == code) for code in CLASS_CODES
    }
    total_area_pct = round(float(sum(d.areaPercent for d in detections)), 2)
    mean_conf = (
        round(float(np.mean([d.confidence for d in detections])), 4) if detections else None
    )

    analysis_id = f"anl-{uuid.uuid4().hex[:12]}"
    display_filename = Path(file.filename or f"{analysis_id}{ext}").name
    stored_filename = save_uploaded_image(settings.uploads_dir, analysis_id, ext, normalized_bytes)

    entity = AnalysisEntity(
        id=analysis_id,
        created_at=datetime.now(timezone.utc),
        source=source,
        filename=display_filename,
        stored_filename=stored_filename,
        image_width=orig_w,
        image_height=orig_h,
        inference_ms=inference_ms,
        conf_threshold_used=effective_conf,
        detections_json=[d.model_dump() for d in detections],
        class_counts_json=dict(class_counts),
        total_damage_area_percent=total_area_pct,
        mean_confidence=mean_conf,
        cluster_status=cluster.status,
        cluster_id=cluster.clusterId,
        cluster_label=cluster.clusterLabel,
        pca_x=cluster.pcaCoords[0] if cluster.pcaCoords is not None else None,
        pca_y=cluster.pcaCoords[1] if cluster.pcaCoords is not None else None,
        origin="fastapi_ai",
    )
    db.add(entity)
    db.commit()
    db.refresh(entity)

    return serialize_analysis(entity, request, settings)
