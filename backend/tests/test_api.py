"""End-to-end API integration tests for NEMROAD FastAPI Backend."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.config import REPO_ROOT


def test_health_endpoint(client: TestClient) -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["model_loaded"] is True
    assert body["clustering_loaded"] is True
    assert body["imgsz"] == 640
    assert body["model_name"] == "v2_expB_yolo11s_640"
    assert body["database_dialect"] == "sqlite"


def test_detect_upload_persist_retrieve_and_delete_lifecycle(client: TestClient) -> None:
    sample_path = REPO_ROOT / "sample_images" / "China_MotorBike_000023.jpg"
    with sample_path.open("rb") as fh:
        res = client.post(
            "/api/detect",
            files={"file": ("China_MotorBike_000023.jpg", fh, "image/jpeg")},
            data={"source": "upload", "conf_threshold": "0.30"},
        )
    assert res.status_code == 201
    record = res.json()
    assert record["origin"] == "fastapi_ai"
    assert record["source"] == "upload"
    assert record["imageWidth"] == 512
    assert record["imageHeight"] == 512
    assert len(record["detections"]) == 1
    assert record["detections"][0]["classCode"] == "D10"
    assert record["cluster"]["status"] == "clustered"
    assert record["cluster"]["clusterId"] == 0
    assert record["cluster"]["pcaCoords"] is not None

    # Image URL served from /uploads/
    upload_path = "/" + record["imageUrl"].split("/", 3)[-1]
    img_res = client.get(upload_path)
    assert img_res.status_code == 200
    assert img_res.headers["content-type"].startswith("image/")

    # List & Detail retrieval
    list_res = client.get("/api/analyses")
    assert list_res.status_code == 200
    items = list_res.json()
    assert len(items) == 1
    assert items[0]["id"] == record["id"]

    detail_res = client.get(f"/api/analyses/{record['id']}")
    assert detail_res.status_code == 200
    assert detail_res.json()["id"] == record["id"]

    # Delete lifecycle
    del_res = client.delete(f"/api/analyses/{record['id']}")
    assert del_res.status_code == 204
    assert client.get(f"/api/analyses/{record['id']}").status_code == 404
    assert client.get(upload_path).status_code == 404


def test_detect_rejects_invalid_file_and_bad_threshold(client: TestClient) -> None:
    bad_file_res = client.post(
        "/api/detect",
        files={"file": ("notes.txt", b"not an image", "text/plain")},
        data={"source": "upload"},
    )
    assert bad_file_res.status_code == 415

    sample_path = REPO_ROOT / "sample_images" / "India_000012.jpg"
    with sample_path.open("rb") as fh:
        bad_conf_res = client.post(
            "/api/detect",
            files={"file": ("India_000012.jpg", fh, "image/jpeg")},
            data={"source": "camera", "conf_threshold": "1.5"},
        )
    assert bad_conf_res.status_code == 422


def test_analytics_and_clustering_endpoints(client: TestClient) -> None:
    model_res = client.get("/api/analytics/model")
    assert model_res.status_code == 200
    model_body = model_res.json()
    assert model_body["status"] == "ready"
    assert model_body["lockedConfThreshold"] == 0.3
    assert "YOLO11s v2" in model_body["modelName"]
    assert abs(model_body["overall"]["mAP50"] - 0.6254) < 0.002
    assert len(model_body["perClass"]) == 4
    assert len(model_body["perCountrySlice"]) == 4
    assert len(model_body["confusionMatrix"]) == 5
    assert len(model_body["variantComparison"]) == 2
    assert len(model_body["valThresholdSweep"]) > 0
    assert len(model_body["bboxSizeSlices"]) == 3

    clusters_res = client.get("/api/clusters")
    assert clusters_res.status_code == 200
    profiles = clusters_res.json()
    assert len(profiles) == 6
    assert sum(p["nImages"] for p in profiles) == 871

    summary_res = client.get("/api/analytics/clustering")
    assert summary_res.status_code == 200
    summary = summary_res.json()
    assert summary["nImagesClustered"] == 871
    assert summary["nNoDamageImages"] == 914
    assert summary["selectedK"] == 6
    assert len(summary["samplePcaPoints"]) > 50
