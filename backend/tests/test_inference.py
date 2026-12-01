"""Golden inference parity and edge-case tests for ONNX + K-Means + PCA."""

from __future__ import annotations

import cv2
import numpy as np

from app.config import REPO_ROOT
from app.services.inference import NemroadInferenceEngine


def _build_engine() -> NemroadInferenceEngine:
    return NemroadInferenceEngine(
        model_dir=REPO_ROOT / "models" / "export_phase6",
        metrics_dir=REPO_ROOT / "reports" / "metrics",
        default_conf=0.30,
        nms_iou=0.70,
    )


def test_onnx_kmeans_pca_golden_parity_china_d10() -> None:
    engine = _build_engine()
    assert engine.model_loaded
    assert engine.clustering_loaded
    assert engine.model_name == "v2_expB_yolo11s_640"
    assert abs(engine.default_conf - 0.30) < 1e-6

    sample_path = REPO_ROOT / "sample_images" / "China_MotorBike_000023.jpg"
    img = cv2.imread(str(sample_path))
    assert img is not None

    detections, latency_ms = engine.detect_image(img, conf_threshold=0.30)
    assert latency_ms > 0
    assert len(detections) == 1

    box = detections[0]
    assert box.classCode == "D10"
    assert abs(box.confidence - 0.6097) < 0.02
    assert abs(box.bbox.x2 - 512.0) < 4.0
    assert abs(box.bbox.y1 - 258.5) < 5.0

    cluster = engine.assign_cluster(detections)
    assert cluster.status == "clustered"
    assert cluster.clusterId == 0
    assert "D10" in cluster.clusterLabel
    assert cluster.pcaCoords is not None
    assert abs(cluster.pcaCoords[0] - 0.264) < 0.15
    assert abs(cluster.pcaCoords[1] - 3.2451) < 0.15


def test_v2_pothole_sample_detection() -> None:
    engine = _build_engine()
    pothole_sample = REPO_ROOT / "frontend" / "public" / "samples" / "lubang-jalan.jpg"
    img = cv2.imread(str(pothole_sample))
    assert img is not None

    detections, _ = engine.detect_image(img, conf_threshold=0.30)
    assert any(det.classCode == "D40" for det in detections)

    cluster = engine.assign_cluster(detections)
    assert cluster.status == "clustered"
    assert cluster.clusterId is not None


def test_zero_detection_routes_to_no_damage() -> None:
    engine = _build_engine()
    blank_road = np.full((640, 640, 3), 128, dtype=np.uint8)
    detections, _ = engine.detect_image(blank_road, conf_threshold=0.50)
    assert detections == []

    cluster = engine.assign_cluster(detections)
    assert cluster.status == "no_damage"
    assert cluster.clusterId is None
    assert cluster.clusterLabel == "No Damage Detected"
    assert cluster.pcaCoords is None
