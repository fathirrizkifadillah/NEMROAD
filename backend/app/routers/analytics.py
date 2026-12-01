"""Analytics & Phase 5 clustering evaluation endpoints."""

from __future__ import annotations

from fastapi import APIRouter

from app.config import Settings
from app.deps import SettingsDep
from app.schemas import ClusterAnalyticsSummary, ClusterProfileSpec, ModelEvaluationSummary
from app.services.reports import (
    load_cluster_profiles,
    load_clustering_summary,
    load_model_evaluation,
)

router = APIRouter(prefix="/api", tags=["analytics"])


@router.get("/analytics/model", response_model=ModelEvaluationSummary)
def get_model_analytics(settings: Settings = SettingsDep) -> ModelEvaluationSummary:
    return load_model_evaluation(settings.metrics_dir, settings.model_dir)


@router.get("/clusters", response_model=list[ClusterProfileSpec])
def get_clusters(settings: Settings = SettingsDep) -> list[ClusterProfileSpec]:
    return load_cluster_profiles(settings.metrics_dir)


@router.get("/analytics/clustering", response_model=ClusterAnalyticsSummary)
def get_clustering_analytics(settings: Settings = SettingsDep) -> ClusterAnalyticsSummary:
    return load_clustering_summary(settings.metrics_dir)
