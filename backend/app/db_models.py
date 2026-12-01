"""SQLAlchemy ORM tables for persisted NEMROAD inspection analyses."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import JSON, DateTime, Float, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class AnalysisEntity(Base):
    """Persisted road damage analysis result including detections and cluster assignment."""

    __tablename__ = "analyses"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
        index=True,
    )
    source: Mapped[str] = mapped_column(String(24), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    image_width: Mapped[int] = mapped_column(Integer, nullable=False)
    image_height: Mapped[int] = mapped_column(Integer, nullable=False)
    inference_ms: Mapped[float | None] = mapped_column(Float, nullable=True)
    conf_threshold_used: Mapped[float] = mapped_column(Float, nullable=False)

    detections_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    class_counts_json: Mapped[dict[str, int]] = mapped_column(JSON, nullable=False, default=dict)
    total_damage_area_percent: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    mean_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)

    cluster_status: Mapped[str] = mapped_column(String(32), nullable=False)
    cluster_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    cluster_label: Mapped[str] = mapped_column(String(255), nullable=False)
    pca_x: Mapped[float | None] = mapped_column(Float, nullable=True)
    pca_y: Mapped[float | None] = mapped_column(Float, nullable=True)

    origin: Mapped[str] = mapped_column(String(48), nullable=False, default="fastapi_ai")
