"""Saved analysis history CRUD router."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db_models import AnalysisEntity
from app.deps import DbSessionDep, SettingsDep, serialize_analysis
from app.schemas import AnalysisRecord
from app.services.storage import delete_stored_image

router = APIRouter(prefix="/api/analyses", tags=["analyses"])


@router.get("", response_model=list[AnalysisRecord])
def list_analyses(
    request: Request,
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = DbSessionDep,
    settings: Settings = SettingsDep,
) -> list[AnalysisRecord]:
    stmt = (
        select(AnalysisEntity)
        .order_by(AnalysisEntity.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    entities = db.scalars(stmt).all()
    return [serialize_analysis(e, request, settings) for e in entities]


@router.get("/{analysis_id}", response_model=AnalysisRecord)
def get_analysis(
    analysis_id: str,
    request: Request,
    db: Session = DbSessionDep,
    settings: Settings = SettingsDep,
) -> AnalysisRecord:
    entity = db.get(AnalysisEntity, analysis_id)
    if entity is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Rekaman analisis tidak ditemukan.",
        )
    return serialize_analysis(entity, request, settings)


@router.delete("/{analysis_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_analysis(
    analysis_id: str,
    db: Session = DbSessionDep,
    settings: Settings = SettingsDep,
) -> Response:
    entity = db.get(AnalysisEntity, analysis_id)
    if entity is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Rekaman analisis tidak ditemukan.",
        )
    stored_filename = entity.stored_filename
    db.delete(entity)
    db.commit()
    delete_stored_image(settings.uploads_dir, stored_filename)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
