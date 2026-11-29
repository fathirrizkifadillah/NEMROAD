"""Phase 4: Validation Threshold Tuning, Holdout Test Evaluation & Multi-Country Slice Analysis (NEMROAD).

Upgrades implemented:
1. Confidence Threshold Sweep (0.10..0.65) on VALIDATION SET ONLY (zero test leakage) -> exports
   `configs/inference_config.json` & `models/export_phase6/inference_config.json`.
2. Holdout Test Set evaluation at the locked threshold:
   - Overall & per-class Precision, Recall, F1, mAP@50, mAP@50:95
   - Confusion Matrix (4 classes + Background)
   - Per-Country Subgroup Slice Evaluation (India vs China_MotorBike vs Czech)
   - BBox Size Slice Recall (small <1%, medium 1-5%, large >5%)
   - Negative-Sample False Positive Rate
   - Side-by-side GT vs Prediction visual comparisons (success & failure cases)
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple

import cv2
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
import yaml
from tqdm import tqdm
from ultralytics import YOLO

CLASS_NAMES = ["D00", "D10", "D20", "D40"]
CLASS_COLORS_BGR = {0: (45, 90, 220), 1: (220, 140, 30), 2: (40, 170, 50), 3: (180, 50, 190)}


def infer_country_from_filename(filename: str) -> str:
    if filename.startswith("India_"):
        return "India"
    if filename.startswith("China_MotorBike_"):
        return "China_MotorBike"
    if filename.startswith("Czech_"):
        return "Czech"
    return "Other"


def compute_iou_matrix(boxes_a: np.ndarray, boxes_b: np.ndarray) -> np.ndarray:
    if len(boxes_a) == 0 or len(boxes_b) == 0:
        return np.zeros((len(boxes_a), len(boxes_b)), dtype=np.float32)
    x1 = np.maximum(boxes_a[:, None, 0], boxes_b[None, :, 0])
    y1 = np.maximum(boxes_a[:, None, 1], boxes_b[None, :, 1])
    x2 = np.minimum(boxes_a[:, None, 2], boxes_b[None, :, 2])
    y2 = np.minimum(boxes_a[:, None, 3], boxes_b[None, :, 3])
    inter = np.maximum(0.0, x2 - x1) * np.maximum(0.0, y2 - y1)
    area_a = np.maximum(0.0, boxes_a[:, 2] - boxes_a[:, 0]) * np.maximum(0.0, boxes_a[:, 3] - boxes_a[:, 1])
    area_b = np.maximum(0.0, boxes_b[:, 2] - boxes_b[:, 0]) * np.maximum(0.0, boxes_b[:, 3] - boxes_b[:, 1])
    union = area_a[:, None] + area_b[None, :] - inter
    return np.where(union > 0, inter / union, 0.0)


def load_yolo_labels_xyxy(label_path: Path, img_w: int, img_h: int) -> Tuple[np.ndarray, np.ndarray]:
    if not label_path.exists():
        return np.zeros((0, 4), dtype=np.float32), np.zeros((0,), dtype=int)
    txt = label_path.read_text(encoding="utf-8").strip()
    if not txt:
        return np.zeros((0, 4), dtype=np.float32), np.zeros((0,), dtype=int)
    boxes, clss = [], []
    for ln in txt.splitlines():
        parts = ln.strip().split()
        if len(parts) != 5:
            continue
        cid = int(parts[0])
        xc, yc, bw, bh = map(float, parts[1:])
        boxes.append([(xc - bw / 2) * img_w, (yc - bh / 2) * img_h, (xc + bw / 2) * img_w, (yc + bh / 2) * img_h])
        clss.append(cid)
    return (
        np.array(boxes, dtype=np.float32) if boxes else np.zeros((0, 4), dtype=np.float32),
        np.array(clss, dtype=int) if clss else np.zeros((0,), dtype=int),
    )


def draw_boxes_rgb(
    image_bgr: np.ndarray, boxes: np.ndarray, classes: np.ndarray, confs: np.ndarray | None = None
) -> np.ndarray:
    canvas = image_bgr.copy()
    for i in range(len(boxes)):
        x1, y1, x2, y2 = [int(round(v)) for v in boxes[i]]
        cid = int(classes[i])
        color = CLASS_COLORS_BGR.get(cid, (0, 200, 200))
        lbl = CLASS_NAMES[cid] if 0 <= cid < 4 else str(cid)
        if confs is not None:
            lbl = f"{lbl} {confs[i]:.2f}"
        cv2.rectangle(canvas, (x1, y1), (x2, y2), color, 2)
        cv2.putText(canvas, lbl, (x1, max(y1 - 6, 16)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, color, 2, cv2.LINE_AA)
    return cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB)


def tune_confidence_on_val(
    model: YOLO,
    val_img_dir: Path,
    val_lbl_dir: Path,
    imgsz: int,
    iou_thres: float = 0.50,
    max_val_images: int | None = None,
) -> Tuple[float, pd.DataFrame]:
    """Sweep confidence thresholds [0.10..0.65] on VALIDATION SET ONLY to pick optimal operating point."""
    val_imgs = sorted(val_img_dir.glob("*.jpg"))
    if max_val_images is not None and len(val_imgs) > max_val_images:
        rng = np.random.default_rng(42)
        idx = np.sort(rng.choice(len(val_imgs), size=max_val_images, replace=False))
        val_imgs = [val_imgs[i] for i in idx]

    print(f"[Phase 4.1] Caching raw predictions on {len(val_imgs):,} validation images (conf>=0.05) for threshold sweep...")
    cached = []
    for img_p in tqdm(val_imgs, desc="Val threshold sweep cache"):
        img_bgr = cv2.imread(str(img_p))
        if img_bgr is None:
            continue
        ih, iw = img_bgr.shape[:2]
        gt_b, gt_c = load_yolo_labels_xyxy(val_lbl_dir / f"{img_p.stem}.txt", iw, ih)
        res = model.predict(source=img_bgr, imgsz=imgsz, conf=0.05, verbose=False)[0]
        if res.boxes is not None and len(res.boxes) > 0:
            pb = res.boxes.xyxy.cpu().numpy().astype(np.float32)
            pc = res.boxes.cls.cpu().numpy().astype(int)
            pconf = res.boxes.conf.cpu().numpy().astype(np.float32)
        else:
            pb = np.zeros((0, 4), dtype=np.float32)
            pc = np.zeros((0,), dtype=int)
            pconf = np.zeros((0,), dtype=np.float32)
        cached.append((gt_b, gt_c, pb, pc, pconf))

    thresholds = [round(t, 2) for t in np.arange(0.10, 0.70, 0.05)]
    rows = []
    for thr in thresholds:
        tp = fp = fn = neg_total = neg_fp = 0
        for gt_b, gt_c, pb, pc, pconf in cached:
            mask = pconf >= thr
            fb, fc, fconf = pb[mask], pc[mask], pconf[mask]
            if len(fconf) > 0:
                order = np.argsort(-fconf)
                fb, fc = fb[order], fc[order]
            if len(gt_b) == 0:
                neg_total += 1
                if len(fb) > 0:
                    neg_fp += 1
            iou_mat = compute_iou_matrix(gt_b, fb)
            m_gt, m_pr = set(), set()
            for pi in range(len(fb)):
                if len(gt_b) == 0:
                    break
                gi = int(np.argmax(iou_mat[:, pi]))
                if float(iou_mat[gi, pi]) >= iou_thres and gi not in m_gt:
                    m_gt.add(gi)
                    m_pr.add(pi)
                    if int(gt_c[gi]) == int(fc[pi]):
                        tp += 1
                    else:
                        fp += 1
                        fn += 1
            fp += len(fb) - len(m_pr)
            fn += len(gt_b) - len(m_gt)

        prec = tp / max(1, tp + fp)
        rec = tp / max(1, tp + fn)
        f1 = 2 * prec * rec / (prec + rec) if (prec + rec) > 0 else 0.0
        rows.append(
            {
                "conf_threshold": thr,
                "tp": tp,
                "fp": fp,
                "fn": fn,
                "precision": round(prec, 4),
                "recall": round(rec, 4),
                "f1_score": round(f1, 4),
                "neg_fp_rate": round(neg_fp / max(1, neg_total), 4),
            }
        )

    sweep_df = pd.DataFrame(rows)
    if sweep_df["f1_score"].max() > 0:
        best_thr = float(sweep_df.loc[sweep_df["f1_score"].idxmax(), "conf_threshold"])
    else:
        best_thr = 0.25
    return best_thr, sweep_df


def evaluate_model(
    project_root: Path,
    weights_path: Path,
    data_yaml_path: Path,
    iou_thres: float = 0.50,
    imgsz: int = 640,
    run_tag: str = "test_eval",
    conf_override: float | None = None,
    max_val_sweep_images: int | None = None,
) -> Dict[str, Any]:
    with data_yaml_path.open("r", encoding="utf-8") as f:
        dcfg = yaml.safe_load(f)

    ds_root = Path(dcfg["path"])
    val_img_dir = ds_root / dcfg["val"]
    val_lbl_dir = ds_root / "labels" / "val"
    test_img_dir = ds_root / dcfg["test"]
    test_lbl_dir = ds_root / "labels" / "test"

    metrics_dir = project_root / "reports" / "metrics"
    figures_dir = project_root / "reports" / "figures"
    configs_dir = project_root / "configs"
    export_dir = project_root / "models" / "export_phase6"
    for d in [metrics_dir, figures_dir, configs_dir, export_dir]:
        d.mkdir(parents=True, exist_ok=True)

    model = YOLO(str(weights_path))

    # 1. Confidence Threshold Tuning on Validation Set ONLY
    if conf_override is not None:
        best_conf = float(conf_override)
        val_sweep_df = pd.DataFrame()
    else:
        best_conf, val_sweep_df = tune_confidence_on_val(
            model, val_img_dir, val_lbl_dir, imgsz=imgsz, iou_thres=iou_thres, max_val_images=max_val_sweep_images
        )
        val_sweep_df.to_csv(metrics_dir / f"phase4_val_threshold_sweep_{run_tag}.csv", index=False)

    # Save locked inference config for Phase 6 FastAPI backend
    inf_cfg = {
        "project": "NEMROAD",
        "run_tag": run_tag,
        "weights_file": weights_path.name,
        "imgsz": imgsz,
        "conf_threshold": best_conf,
        "iou_threshold": iou_thres,
        "class_names": {str(i): c for i, c in enumerate(CLASS_NAMES)},
        "zero_detection_cluster_label": "No Damage Detected",
    }
    (configs_dir / "inference_config.json").write_text(json.dumps(inf_cfg, indent=2), encoding="utf-8")
    (export_dir / "inference_config.json").write_text(json.dumps(inf_cfg, indent=2), encoding="utf-8")

    # 2. Standard Ultralytics test-split evaluation
    print(f"[Phase 4.2] Running Ultralytics val(split='test', imgsz={imgsz})...")
    val_res = model.val(
        data=str(data_yaml_path.resolve()),
        split="test",
        imgsz=imgsz,
        conf=0.001,
        iou=0.6,
        plots=True,
        project=str((project_root / "models" / "results").resolve()),
        name=f"eval_{run_tag}",
        exist_ok=True,
    )

    overall_p = float(val_res.box.mp)
    overall_r = float(val_res.box.mr)
    overall_f1 = 2 * overall_p * overall_r / (overall_p + overall_r) if (overall_p + overall_r) > 0 else 0.0

    per_class_rows = []
    for idx, cname in enumerate(CLASS_NAMES):
        try:
            p, r, ap50, ap5095 = map(float, val_res.box.class_result(idx))
        except Exception:
            p = r = ap50 = ap5095 = 0.0
        f1 = 2 * p * r / (p + r) if (p + r) > 0 else 0.0
        per_class_rows.append(
            {
                "class_id": idx,
                "class_name": cname,
                "precision": round(p, 4),
                "recall": round(r, 4),
                "f1_score": round(f1, 4),
                "mAP50": round(ap50, 4),
                "mAP50_95": round(ap5095, 4),
            }
        )
    per_class_df = pd.DataFrame(per_class_rows)
    per_class_df.to_csv(metrics_dir / f"phase4_per_class_metrics_{run_tag}.csv", index=False)

    # 3. Holdout test per-image inference, confusion matrix, per-country & bbox-size slices
    test_imgs = sorted(test_img_dir.glob("*.jpg"))
    print(f"[Phase 4.3] Evaluating {len(test_imgs):,} holdout test images at locked conf>={best_conf}...")
    cm = np.zeros((5, 5), dtype=int)
    pred_rows: List[Dict[str, Any]] = []
    err_rows: List[Dict[str, Any]] = []
    size_slices = {"small (<1%)": Counter(), "medium (1%-5%)": Counter(), "large (>5%)": Counter()}
    country_stats: Dict[str, Counter] = {}

    for img_p in tqdm(test_imgs, desc="Test evaluation & slicing"):
        img_bgr = cv2.imread(str(img_p))
        if img_bgr is None:
            continue
        ih, iw = img_bgr.shape[:2]
        img_area = float(iw * ih)
        country = infer_country_from_filename(img_p.name)
        country_stats.setdefault(country, Counter())

        gt_b, gt_c = load_yolo_labels_xyxy(test_lbl_dir / f"{img_p.stem}.txt", iw, ih)
        res = model.predict(source=img_bgr, imgsz=imgsz, conf=best_conf, verbose=False)[0]
        if res.boxes is not None and len(res.boxes) > 0:
            pb = res.boxes.xyxy.cpu().numpy().astype(np.float32)
            pc = res.boxes.cls.cpu().numpy().astype(int)
            pconf = res.boxes.conf.cpu().numpy().astype(np.float32)
            order = np.argsort(-pconf)
            pb, pc, pconf = pb[order], pc[order], pconf[order]
        else:
            pb = np.zeros((0, 4), dtype=np.float32)
            pc = np.zeros((0,), dtype=int)
            pconf = np.zeros((0,), dtype=np.float32)

        for b, c, cf in zip(pb, pc, pconf):
            bw, bh = float(max(0.0, b[2] - b[0])), float(max(0.0, b[3] - b[1]))
            pred_rows.append(
                {
                    "country": country,
                    "filename": img_p.name,
                    "class_id": int(c),
                    "class_name": CLASS_NAMES[int(c)] if 0 <= int(c) < 4 else str(c),
                    "confidence": float(cf),
                    "x1": float(b[0]),
                    "y1": float(b[1]),
                    "x2": float(b[2]),
                    "y2": float(b[3]),
                    "bbox_area_pct": round((bw * bh) / img_area * 100.0, 4),
                    "aspect_ratio": round(bw / bh, 4) if bh > 0 else 0.0,
                }
            )

        iou_mat = compute_iou_matrix(gt_b, pb)
        m_gt, m_pr = set(), set()
        tp = fp = fn = 0
        for pi in range(len(pb)):
            if len(gt_b) == 0:
                break
            gi = int(np.argmax(iou_mat[:, pi]))
            if float(iou_mat[gi, pi]) >= iou_thres and gi not in m_gt:
                m_gt.add(gi)
                m_pr.add(pi)
                cm[int(gt_c[gi]), int(pc[pi])] += 1
                if int(gt_c[gi]) == int(pc[pi]):
                    tp += 1
                else:
                    fp += 1
                    fn += 1
        for pi in range(len(pb)):
            if pi not in m_pr:
                cm[4, int(pc[pi])] += 1
                fp += 1
        for gi in range(len(gt_b)):
            gb = gt_b[gi]
            ap = (max(0.0, gb[2] - gb[0]) * max(0.0, gb[3] - gb[1])) / img_area * 100.0
            bkt = "small (<1%)" if ap < 1.0 else ("medium (1%-5%)" if ap <= 5.0 else "large (>5%)")
            if gi in m_gt:
                size_slices[bkt]["detected"] += 1
            else:
                cm[int(gt_c[gi]), 4] += 1
                fn += 1
                size_slices[bkt]["missed"] += 1

        cs = country_stats[country]
        cs["images"] += 1
        cs["gt_boxes"] += len(gt_b)
        cs["tp"] += tp
        cs["fp"] += fp
        cs["fn"] += fn
        if len(gt_b) == 0:
            cs["neg_images"] += 1
            if len(pb) > 0:
                cs["neg_fp_images"] += 1

        err_rows.append(
            {
                "country": country,
                "filename": img_p.name,
                "is_negative_gt": len(gt_b) == 0,
                "gt_count": len(gt_b),
                "pred_count": len(pb),
                "tp": tp,
                "fp": fp,
                "fn": fn,
                "mean_conf": float(np.mean(pconf)) if len(pconf) > 0 else 0.0,
            }
        )

    pred_df = pd.DataFrame(pred_rows)
    err_df = pd.DataFrame(err_rows)
    pred_df.to_csv(metrics_dir / f"phase4_test_predictions_{run_tag}.csv", index=False)
    err_df.to_csv(metrics_dir / f"phase4_image_error_analysis_{run_tag}.csv", index=False)

    country_slice_rows = []
    for c, cs in sorted(country_stats.items()):
        p_c = cs["tp"] / max(1, cs["tp"] + cs["fp"])
        r_c = cs["tp"] / max(1, cs["tp"] + cs["fn"])
        f1_c = 2 * p_c * r_c / (p_c + r_c) if (p_c + r_c) > 0 else 0.0
        country_slice_rows.append(
            {
                "country": c,
                "test_images": cs["images"],
                "gt_boxes": cs["gt_boxes"],
                "tp": cs["tp"],
                "fp": cs["fp"],
                "fn": cs["fn"],
                "precision": round(p_c, 4),
                "recall": round(r_c, 4),
                "f1_score": round(f1_c, 4),
                "neg_fp_rate": round(cs["neg_fp_images"] / max(1, cs["neg_images"]), 4),
            }
        )
    country_slice_df = pd.DataFrame(country_slice_rows)
    country_slice_df.to_csv(metrics_dir / f"phase4_country_slice_metrics_{run_tag}.csv", index=False)

    size_slice_summary = {
        bkt: {
            "total_gt_boxes": int(cnt["detected"] + cnt["missed"]),
            "detected": int(cnt["detected"]),
            "missed": int(cnt["missed"]),
            "detection_recall": round(cnt["detected"] / max(1, cnt["detected"] + cnt["missed"]), 4),
        }
        for bkt, cnt in size_slices.items()
    }

    # 4. Plots
    sns.set_theme(style="whitegrid")
    plt.rcParams["savefig.dpi"] = 300

    if len(val_sweep_df) > 0:
        fig, ax = plt.subplots(figsize=(9, 4.5))
        ax.plot(val_sweep_df["conf_threshold"], val_sweep_df["precision"], marker="o", label="Precision")
        ax.plot(val_sweep_df["conf_threshold"], val_sweep_df["recall"], marker="s", label="Recall")
        ax.plot(val_sweep_df["conf_threshold"], val_sweep_df["f1_score"], marker="^", linewidth=2.2, label="F1-Score")
        ax.plot(val_sweep_df["conf_threshold"], val_sweep_df["neg_fp_rate"], linestyle="--", label="Neg. FP Rate")
        ax.axvline(best_conf, color="#E15759", linestyle=":", label=f"Locked conf={best_conf}")
        ax.set_title(f"Tuning Confidence Threshold pada Validation Set ({run_tag})")
        ax.set_xlabel("Confidence Threshold")
        ax.set_ylabel("Skor / Rasio")
        ax.set_ylim(-0.02, 1.05)
        ax.legend()
        plt.tight_layout()
        plt.savefig(figures_dir / f"phase4_val_threshold_sweep_{run_tag}.png", bbox_inches="tight")
        plt.close(fig)

    fig, ax = plt.subplots(figsize=(7.5, 6.2))
    cm_labels = CLASS_NAMES + ["Background"]
    sns.heatmap(cm, annot=True, fmt="d", cmap="Blues", xticklabels=cm_labels, yticklabels=cm_labels, ax=ax)
    ax.set_title(f"Confusion Matrix Test Set (conf>={best_conf}, IoU>={iou_thres}) - {run_tag}")
    ax.set_xlabel("Prediksi")
    ax.set_ylabel("Ground Truth")
    plt.tight_layout()
    plt.savefig(figures_dir / f"phase4_confusion_matrix_{run_tag}.png", bbox_inches="tight")
    plt.close(fig)

    def save_grid(sub_df: pd.DataFrame, title: str, out_path: Path) -> None:
        if len(sub_df) == 0:
            return
        n = min(3, len(sub_df))
        fig, axes = plt.subplots(n, 2, figsize=(11, 4.0 * n))
        if n == 1:
            axes = np.array([axes])
        for r_idx, (_, rec) in enumerate(sub_df.head(n).iterrows()):
            ip = test_img_dir / rec["filename"]
            ib = cv2.imread(str(ip))
            ih, iw = ib.shape[:2]
            gb, gc = load_yolo_labels_xyxy(test_lbl_dir / f"{ip.stem}.txt", iw, ih)
            pr = model.predict(source=ib, imgsz=imgsz, conf=best_conf, verbose=False)[0]
            if pr.boxes is not None and len(pr.boxes) > 0:
                pb_ = pr.boxes.xyxy.cpu().numpy().astype(np.float32)
                pc_ = pr.boxes.cls.cpu().numpy().astype(int)
                pf_ = pr.boxes.conf.cpu().numpy().astype(np.float32)
            else:
                pb_, pc_, pf_ = np.zeros((0, 4), dtype=np.float32), np.zeros((0,), dtype=int), np.zeros((0,), dtype=np.float32)
            axes[r_idx, 0].imshow(draw_boxes_rgb(ib, gb, gc))
            axes[r_idx, 0].set_title(f"GT [{rec['country']}]: {rec['filename']} (n={len(gb)})", fontsize=9)
            axes[r_idx, 0].axis("off")
            axes[r_idx, 1].imshow(draw_boxes_rgb(ib, pb_, pc_, pf_))
            axes[r_idx, 1].set_title(f"Pred: TP={rec['tp']}, FP={rec['fp']}, FN={rec['fn']}", fontsize=9)
            axes[r_idx, 1].axis("off")
        fig.suptitle(title, fontsize=12, y=1.01)
        plt.tight_layout()
        plt.savefig(out_path, bbox_inches="tight")
        plt.close(fig)

    succ = err_df[(err_df["tp"] > 0) & (err_df["fn"] == 0) & (err_df["fp"] == 0)]
    if len(succ) == 0:
        succ = err_df[err_df["tp"] > 0].sort_values("tp", ascending=False)
    fail = err_df[(err_df["fn"] > 0) | (err_df["fp"] > 0)].sort_values(["fn", "fp"], ascending=False)
    save_grid(succ, f"NEMROAD — Contoh Deteksi Berhasil ({run_tag})", figures_dir / f"phase4_examples_success_{run_tag}.png")
    save_grid(fail, f"NEMROAD — Contoh Kesalahan Deteksi / FP & FN ({run_tag})", figures_dir / f"phase4_examples_failure_{run_tag}.png")

    neg_df = err_df[err_df["is_negative_gt"]]
    summary = {
        "project": "NEMROAD",
        "evaluated_at_utc": datetime.now(timezone.utc).isoformat(),
        "run_tag": run_tag,
        "weights_path": str(weights_path),
        "locked_conf_threshold_from_val": best_conf,
        "iou_threshold": iou_thres,
        "test_images_evaluated": len(err_df),
        "overall_metrics": {
            "precision": round(overall_p, 4),
            "recall": round(overall_r, 4),
            "f1_score": round(overall_f1, 4),
            "mAP50": round(float(val_res.box.map50), 4),
            "mAP50_95": round(float(val_res.box.map), 4),
        },
        "operating_point_counts": {
            "total_gt_boxes": int(err_df["gt_count"].sum()),
            "total_pred_boxes": int(err_df["pred_count"].sum()),
            "total_tp": int(err_df["tp"].sum()),
            "total_fp": int(err_df["fp"].sum()),
            "total_fn": int(err_df["fn"].sum()),
            "negative_images_count": int(len(neg_df)),
            "negative_sample_fp_rate": round(float((neg_df["pred_count"] > 0).mean()) if len(neg_df) else 0.0, 4),
        },
        "per_class_metrics": per_class_rows,
        "per_country_slice_metrics": country_slice_rows,
        "bbox_size_slice_recall": size_slice_summary,
        "confusion_matrix_labels": cm_labels,
        "confusion_matrix": cm.tolist(),
    }
    out_json = metrics_dir / f"phase4_evaluation_summary_{run_tag}.json"
    out_json.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"[NEMROAD Phase 4] Complete. Summary saved to {out_json}")
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Evaluate NEMROAD YOLO detector.")
    parser.add_argument("--weights", type=Path, required=True)
    parser.add_argument("--data", type=Path, default=Path(__file__).resolve().parents[2] / "configs" / "data.yaml")
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--iou", type=float, default=0.50)
    parser.add_argument("--conf", type=float, default=None)
    parser.add_argument("--tag", type=str, default="test_eval")
    parser.add_argument("--max-val-sweep", type=int, default=None)
    args = parser.parse_args()
    evaluate_model(
        Path(__file__).resolve().parents[2],
        args.weights,
        args.data,
        iou_thres=args.iou,
        imgsz=args.imgsz,
        run_tag=args.tag,
        conf_override=args.conf,
        max_val_sweep_images=args.max_val_sweep,
    )
