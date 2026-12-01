"""Pytest fixtures providing isolated temp database & uploads directory per test session."""

from __future__ import annotations

from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import REPO_ROOT, Settings
from app.main import create_app


@pytest.fixture
def isolated_settings(tmp_path: Path) -> Settings:
    return Settings(
        app_name="NEMROAD Test API",
        model_dir=REPO_ROOT / "models" / "export_phase6",
        metrics_dir=REPO_ROOT / "reports" / "metrics",
        uploads_dir=tmp_path / "uploads",
        database_url=f"sqlite:///{(tmp_path / 'test_nemroad.db').as_posix()}",
        default_conf_threshold=0.25,
        nms_iou_threshold=0.70,
        max_upload_bytes=10 * 1024 * 1024,
        cors_origins=["http://localhost:3000"],
        public_base_url="",
    )


@pytest.fixture
def client(isolated_settings: Settings) -> Generator[TestClient, None, None]:
    app = create_app(settings_override=isolated_settings)
    with TestClient(app) as test_client:
        yield test_client
