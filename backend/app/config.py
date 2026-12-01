"""Runtime configuration loader for NEMROAD FastAPI Backend."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent

# Load backend/.env first if present, then repo root .env without overwriting explicit env vars
load_dotenv(BACKEND_DIR / ".env", override=False)
load_dotenv(REPO_ROOT / ".env", override=False)


def _resolve_path(raw: str, default_path: Path) -> Path:
    if not raw.strip():
        return default_path.resolve()
    p = Path(raw.strip())
    if p.is_absolute():
        return p.resolve()
    # Try relative to backend dir first if ./ or ../, otherwise repo root
    cand_backend = (BACKEND_DIR / p).resolve()
    if cand_backend.exists() or raw.strip().startswith("."):
        return cand_backend
    return (REPO_ROOT / p).resolve()


@dataclass(frozen=True)
class Settings:
    app_name: str
    model_dir: Path
    metrics_dir: Path
    uploads_dir: Path
    database_url: str
    default_conf_threshold: float
    nms_iou_threshold: float
    max_upload_bytes: int
    cors_origins: list[str]
    public_base_url: str


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    model_dir = _resolve_path(
        os.getenv("NEMROAD_MODEL_DIR", ""),
        REPO_ROOT / "models" / "export_phase6",
    )
    metrics_dir = _resolve_path(
        os.getenv("NEMROAD_METRICS_DIR", ""),
        REPO_ROOT / "reports" / "metrics",
    )
    uploads_dir = _resolve_path(
        os.getenv("NEMROAD_UPLOADS_DIR", ""),
        BACKEND_DIR / "uploads",
    )

    default_db_file = (BACKEND_DIR / "data" / "nemroad.db").resolve()
    database_url = os.getenv("DATABASE_URL", "").strip()
    if not database_url:
        database_url = f"sqlite:///{default_db_file.as_posix()}"

    raw_origins = os.getenv(
        "NEMROAD_CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    )
    cors_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]

    return Settings(
        app_name="NEMROAD AI Road Inspection API",
        model_dir=model_dir,
        metrics_dir=metrics_dir,
        uploads_dir=uploads_dir,
        database_url=database_url,
        default_conf_threshold=float(os.getenv("NEMROAD_CONF_THRESHOLD", "0.25")),
        nms_iou_threshold=float(os.getenv("NEMROAD_NMS_IOU_THRESHOLD", "0.70")),
        max_upload_bytes=10 * 1024 * 1024,
        cors_origins=cors_origins,
        public_base_url=os.getenv("NEMROAD_PUBLIC_BASE_URL", "").strip().rstrip("/"),
    )
