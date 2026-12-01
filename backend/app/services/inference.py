"""Pure ONNX Runtime inference engine + K-Means & PCA clustering service."""

from __future__ import annotations

import csv
import json
import time
import warnings
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import joblib
import numpy as np
import onnxruntime as ort

from app.schemas import BBoxCoords, ClusterAssignment, DamageClassCode, DetectionBox

CLASS_CODES: tuple[DamageClassCode, ...] = ("D00", "D10", "D20", "D40")
CLASS_LABELS: dict[DamageClassCode, str] = {
    "D00": "Longitudinal Crack",
    "D10": "Transverse Crack",
    "D20": "Alligator Crack",
    "D40": "Pothole",
}
SKEWED_FEATURES = {
    "total_objects",
    "mean_bbox_area_pct",
    "total_damage_area_pct",
    "mean_aspect_ratio",
}


def letterbox_bgr(
    image_bgr: np.ndarray, new_shape: tuple[int, int] = (640, 640), color: tuple[int, int, int] = (114, 114, 114)
) -> tuple[np.ndarray, float, tuple[int, int]]:
    """Resize and pad image cleanly matching Ultralytics LetterBox behavior."""
    orig_h, orig_w = image_bgr.shape[:2]
    target_h, target_w = new_shape

    ratio = min(target_h / orig_h, target_w / orig_w)
    unpad_w = int(round(orig_w * ratio))
    unpad_h = int(round(orig_h * ratio))

    dw = (target_w - unpad_w) / 2.0
    dh = (target_h - unpad_h) / 2.0

    resized = (
        cv2.resize(image_bgr, (unpad_w, unpad_h), interpolation=cv2.INTER_LINEAR)
        if (orig_w, orig_h) != (unpad_w, unpad_h)
        else image_bgr
    )

    top, bottom = int(round(dh - 0.1)), int(round(dh + 0.1))
    left, right = int(round(dw - 0.1)), int(round(dw + 0.1))
    padded = cv2.copyMakeBorder(resized, top, bottom, left, right, cv2.BORDER_CONSTANT, value=color)
    return padded, ratio, (left, top)


def build_cluster_profile_label(row: dict[str, str]) -> str:
    """Summarize empirical cluster profile descriptively (never as severity grades)."""
    props: list[tuple[DamageClassCode, float]] = [
        ("D00", float(row["prop_D00"])),
        ("D10", float(row["prop_D10"])),
        ("D20", float(row["prop_D20"])),
        ("D40", float(row["prop_D40"])),
    ]
    props.sort(key=lambda item: item[1], reverse=True)
    top_code, top_prop = props[0]
    total_obj = float(row["total_objects"])
    total_area = float(row["total_damage_area_pct"])
    aspect = float(row["mean_aspect_ratio"])

    if top_prop >= 0.80:
        lead = f"Dominan {top_code} ({top_prop * 100:.1f}%)"
    else:
        secondary = [f"{code}" for code, p in props[:3] if p >= 0.15]
        lead = f"Campuran {'/'.join(secondary)}"

    if total_area >= 35.0:
        trait = f"area sangat luas ({total_area:.1f}%)"
    elif aspect >= 4.0:
        trait = f"melintang lebar (AR {aspect:.2f})"
    elif aspect <= 0.85:
        trait = f"memanjang vertikal (AR {aspect:.2f})"
    elif total_obj >= 2.5:
        trait = f"multi-objek ({total_obj:.2f}/citra)"
    else:
        trait = f"area {total_area:.1f}% ({total_obj:.2f} objek/citra)"

    return f"{lead} | {trait}"


@dataclass(frozen=True)
class ClusterMathParams:
    """Extracted numeric parameters for version-stable sklearn inference."""

    feature_cols: list[str]
    preprocessing_variant: str
    zero_detection_label: str
    scaler_mean: np.ndarray
    scaler_scale: np.ndarray
    cluster_centers: np.ndarray
    pca_mean: np.ndarray | None
    pca_components: np.ndarray | None
    cluster_labels: dict[int, str]


class NemroadInferenceEngine:
    """Thread-safe holder for ONNX object detection and K-Means/PCA pattern clustering."""

    def __init__(self, model_dir: Path, metrics_dir: Path, default_conf: float, nms_iou: float) -> None:
        self.model_dir = model_dir
        self.metrics_dir = metrics_dir
        self.default_conf = default_conf
        self.nms_iou = nms_iou

        self.config: dict[str, Any] = {}
        self.imgsz: int = 640
        self.model_name: str = "nemroad_expA_yolo11n_640"
        self.session: ort.InferenceSession | None = None
        self.input_name: str = "images"
        self.cluster_params: ClusterMathParams | None = None
        self.load()

    @property
    def model_loaded(self) -> bool:
        return self.session is not None

    @property
    def clustering_loaded(self) -> bool:
        return self.cluster_params is not None

    def load(self) -> None:
        cfg_path = self.model_dir / "inference_config.json"
        if cfg_path.exists():
            self.config = json.loads(cfg_path.read_text(encoding="utf-8"))
            self.imgsz = int(self.config.get("imgsz", 640))
            if "conf_threshold" in self.config:
                self.default_conf = float(self.config["conf_threshold"])

        holdout_path = self.metrics_dir / "phase4_holdout_summary_full.json"
        if holdout_path.exists():
            try:
                holdout_meta = json.loads(holdout_path.read_text(encoding="utf-8"))
                if holdout_meta.get("selected_variant"):
                    self.model_name = str(holdout_meta["selected_variant"])
            except Exception:
                pass
        elif self.config.get("model_name"):
            self.model_name = str(self.config["model_name"])
        elif self.config.get("mode"):
            self.model_name = f"nemroad_{self.config['mode']}"

        onnx_filename = str(self.config.get("onnx", "best.onnx"))
        onnx_path = self.model_dir / onnx_filename
        if not onnx_path.exists():
            onnx_path = self.model_dir / "best.onnx"

        if onnx_path.exists():
            sess_opts = ort.SessionOptions()
            sess_opts.inter_op_num_threads = 1
            sess_opts.intra_op_num_threads = 4
            self.session = ort.InferenceSession(
                str(onnx_path),
                sess_options=sess_opts,
                providers=["CPUExecutionProvider"],
            )
            self.input_name = self.session.get_inputs()[0].name

        cluster_labels = self._load_cluster_labels()
        joblib_path = self.model_dir / "kmeans_pipeline.joblib"
        if joblib_path.exists():
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                bundle = joblib.load(joblib_path)

            pipe = bundle["pipeline"]
            preprocessor = pipe.named_steps["preprocessor"]
            scaler = preprocessor.named_steps["sc"]
            kmeans = pipe.named_steps["kmeans"]
            pca = bundle.get("pca")

            self.cluster_params = ClusterMathParams(
                feature_cols=list(bundle["feature_cols"]),
                preprocessing_variant=str(bundle.get("preprocessing_variant", "raw_standard")),
                zero_detection_label=str(bundle.get("zero_detection_label", "No Damage Detected")),
                scaler_mean=np.asarray(scaler.mean_, dtype=np.float64),
                scaler_scale=np.asarray(scaler.scale_, dtype=np.float64),
                cluster_centers=np.asarray(kmeans.cluster_centers_, dtype=np.float64),
                pca_mean=np.asarray(pca.mean_, dtype=np.float64) if pca is not None else None,
                pca_components=np.asarray(pca.components_, dtype=np.float64) if pca is not None else None,
                cluster_labels=cluster_labels,
            )

    def _load_cluster_labels(self) -> dict[int, str]:
        profiles_csv = self.metrics_dir / "phase5_cluster_profiles_yolo_test_predictions.csv"
        if not profiles_csv.exists():
            return {}
        labels: dict[int, str] = {}
        with profiles_csv.open("r", encoding="utf-8") as fh:
            for row in csv.DictReader(fh):
                cid = int(row["cluster_id"])
                labels[cid] = build_cluster_profile_label(row)
        return labels

    def detect_image(
        self, image_bgr: np.ndarray, conf_threshold: float | None = None
    ) -> tuple[list[DetectionBox], float]:
        """Run ONNX object detection and return boxes sorted by descending confidence."""
        if self.session is None:
            raise RuntimeError("Model ONNX belum termuat.")

        threshold = float(conf_threshold if conf_threshold is not None else self.default_conf)
        orig_h, orig_w = image_bgr.shape[:2]
        img_area = float(max(1, orig_w * orig_h))

        t0 = time.perf_counter()
        padded, gain, (pad_w, pad_h) = letterbox_bgr(image_bgr, (self.imgsz, self.imgsz))
        rgb = cv2.cvtColor(padded, cv2.COLOR_BGR2RGB)
        tensor = np.ascontiguousarray(rgb.transpose(2, 0, 1), dtype=np.float32) / 255.0
        blob = np.expand_dims(tensor, axis=0)

        outputs = self.session.run(None, {self.input_name: blob})
        inference_ms = (time.perf_counter() - t0) * 1000.0

        # Expected shape from YOLO11 ONNX export: (1, 8, 8400) -> transpose to (8400, 8)
        raw_preds = outputs[0][0].T
        cx, cy, bw, bh = raw_preds[:, 0], raw_preds[:, 1], raw_preds[:, 2], raw_preds[:, 3]
        cls_scores = raw_preds[:, 4:]

        cls_ids = np.argmax(cls_scores, axis=1)
        confs = cls_scores[np.arange(len(raw_preds)), cls_ids]

        keep_mask = confs >= threshold
        if not np.any(keep_mask):
            return [], round(inference_ms, 2)

        cx = cx[keep_mask]
        cy = cy[keep_mask]
        bw = bw[keep_mask]
        bh = bh[keep_mask]
        confs = confs[keep_mask]
        cls_ids = cls_ids[keep_mask]

        x1 = cx - bw / 2.0
        y1 = cy - bh / 2.0

        # Offset by class ID so NMS isolates intra-class duplicates like Ultralytics non_max_suppression
        max_wh = 7680.0
        nms_boxes = [
            [float(x1[i] + cls_ids[i] * max_wh), float(y1[i] + cls_ids[i] * max_wh), float(bw[i]), float(bh[i])]
            for i in range(len(confs))
        ]
        indices = cv2.dnn.NMSBoxes(nms_boxes, confs.tolist(), score_threshold=threshold, nms_threshold=self.nms_iou)

        if len(indices) == 0:
            return [], round(inference_ms, 2)

        flat_idx = np.asarray(indices).reshape(-1).tolist()
        flat_idx.sort(key=lambda idx: float(confs[idx]), reverse=True)

        detections: list[DetectionBox] = []
        for rank, idx in enumerate(flat_idx, start=1):
            cid = int(cls_ids[idx])
            code: DamageClassCode = CLASS_CODES[cid] if 0 <= cid < len(CLASS_CODES) else "D00"
            bx1 = float(np.clip((x1[idx] - pad_w) / gain, 0.0, float(orig_w)))
            by1 = float(np.clip((y1[idx] - pad_h) / gain, 0.0, float(orig_h)))
            bx2 = float(np.clip((x1[idx] + bw[idx] - pad_w) / gain, 0.0, float(orig_w)))
            by2 = float(np.clip((y1[idx] + bh[idx] - pad_h) / gain, 0.0, float(orig_h)))

            box_w = max(0.0, bx2 - bx1)
            box_h = max(0.0, by2 - by1)
            if box_w <= 0.5 or box_h <= 0.5:
                continue

            detections.append(
                DetectionBox(
                    id=f"det-{rank}",
                    classCode=code,
                    className=CLASS_LABELS[code],
                    confidence=round(float(confs[idx]), 4),
                    bbox=BBoxCoords(
                        x1=round(bx1, 1),
                        y1=round(by1, 1),
                        x2=round(bx2, 1),
                        y2=round(by2, 1),
                    ),
                    areaPercent=round((box_w * box_h) / img_area * 100.0, 2),
                    aspectRatio=round(box_w / box_h, 2) if box_h > 0 else 0.0,
                )
            )

        return detections, round(inference_ms, 2)

    def assign_cluster(self, detections: list[DetectionBox]) -> ClusterAssignment:
        """Assign image morphology & class composition to Phase 5 K-Means cluster (or No Damage)."""
        if self.cluster_params is None:
            return ClusterAssignment(
                status="no_damage" if len(detections) == 0 else "clustered",
                clusterId=None,
                clusterLabel="Model clustering tidak tersedia",
                pcaCoords=None,
            )

        params = self.cluster_params
        if len(detections) == 0:
            return ClusterAssignment(
                status="no_damage",
                clusterId=None,
                clusterLabel=params.zero_detection_label,
                pcaCoords=None,
            )

        n_obj = len(detections)
        counts = {code: sum(1 for d in detections if d.classCode == code) for code in CLASS_CODES}
        feature_map = {
            "total_objects": float(n_obj),
            "class_diversity": float(len({d.classCode for d in detections})),
            "prop_D00": counts["D00"] / n_obj,
            "prop_D10": counts["D10"] / n_obj,
            "prop_D20": counts["D20"] / n_obj,
            "prop_D40": counts["D40"] / n_obj,
            "mean_bbox_area_pct": float(np.mean([d.areaPercent for d in detections])),
            "total_damage_area_pct": float(np.sum([d.areaPercent for d in detections])),
            "mean_aspect_ratio": float(np.mean([d.aspectRatio for d in detections])),
            "mean_confidence": float(np.mean([d.confidence for d in detections])),
        }

        vec = np.array([feature_map[col] for col in params.feature_cols], dtype=np.float64)
        if params.preprocessing_variant == "log1p_standard":
            for i, col in enumerate(params.feature_cols):
                if col in SKEWED_FEATURES:
                    vec[i] = np.log1p(max(0.0, vec[i]))

        scaled = (vec - params.scaler_mean) / np.where(params.scaler_scale == 0.0, 1.0, params.scaler_scale)
        dists = np.linalg.norm(params.cluster_centers - scaled, axis=1)
        cluster_id = int(np.argmin(dists))

        pca_coords: tuple[float, float] | None = None
        if params.pca_mean is not None and params.pca_components is not None:
            proj = (scaled - params.pca_mean) @ params.pca_components.T
            pca_coords = (round(float(proj[0]), 4), round(float(proj[1]), 4))

        label = params.cluster_labels.get(cluster_id, f"Cluster {cluster_id}")
        return ClusterAssignment(
            status="clustered",
            clusterId=cluster_id,
            clusterLabel=label,
            pcaCoords=pca_coords,
        )
