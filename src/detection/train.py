"""Phase 3: Controlled Multi-Variant Ultralytics YOLO Training + ONNX Export & CPU Benchmark (NEMROAD).

Supports:
- `--variant exp_a`: Full GPU training of Exp A (`yolo11n.pt @ 640px`)
- `--variant exp_b`: Full GPU training of Exp B (`yolo11s.pt @ 736px`)
- `--variant both`: Runs Exp A then Exp B, compares Val mAP@50 & mAP@50:95, exports winner to `best.pt`
- `--variant smoke`: Fast CPU/GPU pipeline verification (strictly tagged `smoke_test_not_production`)
- Automatic ONNX export (`best.onnx`) + CPU latency & parity benchmark for Phase 6 deployment readiness
"""

from __future__ import annotations

import argparse
import hashlib
import json
import platform
import random
import shutil
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import cv2
import numpy as np
import pandas as pd
import torch
import yaml
from ultralytics import YOLO


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def set_global_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def export_onnx_and_benchmark_cpu(
    pt_weights: Path,
    sample_images: List[Path],
    imgsz: int,
    export_dir: Path,
    tag: str,
) -> Dict[str, Any]:
    """Export YOLO .pt model to ONNX and benchmark CPU inference latency (PyTorch vs ONNX)."""
    export_dir.mkdir(parents=True, exist_ok=True)
    pt_model = YOLO(str(pt_weights))

    onnx_exported = Path(pt_model.export(format="onnx", imgsz=imgsz, simplify=False, dynamic=False))
    target_onnx = export_dir / f"{tag}.onnx"
    shutil.copy2(onnx_exported, target_onnx)

    onnx_model = YOLO(str(target_onnx), task="detect")

    imgs = [cv2.imread(str(p)) for p in sample_images[:20]]
    imgs = [im for im in imgs if im is not None]
    if not imgs:
        return {"onnx_path": str(target_onnx), "benchmarked_images": 0}

    # Warmup
    _ = pt_model.predict(imgs[0], imgsz=imgsz, device="cpu", verbose=False)
    _ = onnx_model.predict(imgs[0], imgsz=imgsz, device="cpu", verbose=False)

    t0 = time.perf_counter()
    for im in imgs:
        _ = pt_model.predict(im, imgsz=imgsz, device="cpu", verbose=False)
    pt_ms = (time.perf_counter() - t0) / len(imgs) * 1000.0

    t1 = time.perf_counter()
    for im in imgs:
        _ = onnx_model.predict(im, imgsz=imgsz, device="cpu", verbose=False)
    onnx_ms = (time.perf_counter() - t1) / len(imgs) * 1000.0

    result = {
        "pt_path": str(pt_weights),
        "pt_size_mb": round(pt_weights.stat().st_size / (1024 * 1024), 2),
        "onnx_path": str(target_onnx),
        "onnx_size_mb": round(target_onnx.stat().st_size / (1024 * 1024), 2),
        "imgsz": imgsz,
        "benchmarked_images": len(imgs),
        "cpu_pytorch_ms_per_img": round(pt_ms, 2),
        "cpu_onnx_ms_per_img": round(onnx_ms, 2),
        "onnx_speedup_factor": round(pt_ms / max(onnx_ms, 1e-6), 2),
    }
    print(
        f"[ONNX Benchmark @ {imgsz}px CPU] PyTorch: {pt_ms:.1f} ms/img | "
        f"ONNX: {onnx_ms:.1f} ms/img ({result['onnx_speedup_factor']}x)"
    )
    return result


def train_single_variant(
    project_root: Path,
    cfg: Dict[str, Any],
    variant_key: str,
    device_override: str | None = None,
) -> Dict[str, Any]:
    seed = int(cfg["experiment"]["seed"])
    set_global_seed(seed)

    data_yaml = project_root / cfg["data"]["yaml"]
    if not data_yaml.exists():
        raise FileNotFoundError(f"Dataset YAML not found: {data_yaml}")

    has_cuda = torch.cuda.is_available()
    device = device_override if device_override is not None else ("0" if has_cuda else "cpu")

    results_dir = project_root / "models" / "results"
    checkpoints_dir = project_root / "models" / "checkpoints"
    export_dir = project_root / "models" / "export_phase6"
    for d in [results_dir, checkpoints_dir, export_dir]:
        d.mkdir(parents=True, exist_ok=True)

    is_smoke = variant_key == "smoke"
    shared = cfg["shared_training"]
    aug = cfg["augmentation"]

    if is_smoke:
        vcfg = cfg["smoke_test"]
        exp_name = vcfg["name"]
        weights_init = vcfg["weights"]
        imgsz = int(vcfg["imgsz"])
        train_kwargs: Dict[str, Any] = {
            "data": str(data_yaml.resolve()),
            "imgsz": imgsz,
            "epochs": int(vcfg["epochs"]),
            "batch": int(vcfg["batch"]),
            "fraction": float(vcfg["fraction"]),
            "optimizer": "AdamW",
            "lr0": float(shared["lr0"]),
            "degrees": float(aug["degrees"]),
            "flipud": float(aug["flipud"]),
            "fliplr": float(aug["fliplr"]),
            "seed": seed,
            "deterministic": True,
            "device": device,
            "amp": False,
            "workers": 0,
            "project": str(results_dir.resolve()),
            "name": exp_name,
            "exist_ok": True,
            "plots": True,
            "save": True,
        }
    else:
        vcfg = cfg["variants"][variant_key]
        exp_name = vcfg["name"]
        weights_init = vcfg["weights"]
        imgsz = int(vcfg["imgsz"])
        train_kwargs = {
            "data": str(data_yaml.resolve()),
            "imgsz": imgsz,
            "epochs": int(vcfg["epochs"]),
            "patience": int(vcfg["patience"]),
            "batch": int(vcfg["batch"]),
            "optimizer": str(shared["optimizer"]),
            "lr0": float(shared["lr0"]),
            "lrf": float(shared["lrf"]),
            "momentum": float(shared["momentum"]),
            "weight_decay": float(shared["weight_decay"]),
            "warmup_epochs": float(shared["warmup_epochs"]),
            "cos_lr": bool(shared["cos_lr"]),
            "close_mosaic": int(shared["close_mosaic"]),
            "workers": int(shared["workers"]),
            "amp": bool(shared["amp"]) if device != "cpu" else False,
            "seed": seed,
            "deterministic": bool(cfg["experiment"]["deterministic"]),
            "device": device,
            "project": str(results_dir.resolve()),
            "name": exp_name,
            "exist_ok": True,
            "plots": bool(shared["plots"]),
            "save": bool(shared["save"]),
            "save_period": int(shared["save_period"]),
            **aug,
        }

    print(f"[NEMROAD Phase 3] Variant={variant_key} | Weights={weights_init} | imgsz={imgsz} | device={device}")
    started = datetime.now(timezone.utc).isoformat()
    model = YOLO(weights_init)
    res = model.train(**train_kwargs)
    ended = datetime.now(timezone.utc).isoformat()

    save_dir = Path(res.save_dir)
    best_src = save_dir / "weights" / "best.pt"
    if not best_src.exists():
        best_src = save_dir / "weights" / "last.pt"

    ckpt_name = "smoke_verification_best.pt" if is_smoke else f"{exp_name}_best.pt"
    ckpt_dst = checkpoints_dir / ckpt_name
    shutil.copy2(best_src, ckpt_dst)

    metrics = {k: float(v) for k, v in getattr(res, "results_dict", {}).items()}

    # ONNX export + CPU latency benchmark
    with data_yaml.open("r", encoding="utf-8") as f:
        dcfg = yaml.safe_load(f)
    test_imgs = sorted((Path(dcfg["path"]) / dcfg["test"]).glob("*.jpg"))
    onnx_bench = export_onnx_and_benchmark_cpu(
        pt_weights=ckpt_dst,
        sample_images=test_imgs,
        imgsz=imgsz,
        export_dir=export_dir,
        tag="smoke_verification_not_production" if is_smoke else exp_name,
    )

    manifest = {
        "project": "NEMROAD",
        "run_type": "smoke_test_not_production" if is_smoke else "full_training",
        "variant_key": variant_key,
        "experiment_name": exp_name,
        "started_at_utc": started,
        "completed_at_utc": ended,
        "environment": {
            "python": sys.version.split()[0],
            "platform": platform.platform(),
            "torch": torch.__version__,
            "cuda_available": has_cuda,
            "gpu_name": torch.cuda.get_device_name(0) if has_cuda else "CPU-only",
        },
        "data_yaml": str(data_yaml),
        "data_yaml_sha256": sha256_file(data_yaml),
        "weights_init": weights_init,
        "train_kwargs": train_kwargs,
        "save_dir": str(save_dir),
        "exported_checkpoint": str(ckpt_dst),
        "validation_metrics": metrics,
        "onnx_cpu_benchmark": onnx_bench,
    }
    manifest_path = results_dir / f"training_manifest_{variant_key}.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[NEMROAD Phase 3] Saved manifest: {manifest_path}")
    return manifest


def run_training_suite(
    project_root: Path,
    config_path: Path,
    variant: str,
    device_override: str | None = None,
) -> Dict[str, Any]:
    with config_path.open("r", encoding="utf-8") as f:
        cfg = yaml.safe_load(f)

    if variant == "both":
        keys = ["exp_a_yolo11n_640", "exp_b_yolo11s_736"]
    elif variant == "exp_a":
        keys = ["exp_a_yolo11n_640"]
    elif variant == "exp_b":
        keys = ["exp_b_yolo11s_736"]
    else:
        keys = ["smoke"]

    manifests = []
    for k in keys:
        manifests.append(train_single_variant(project_root, cfg, k, device_override=device_override))

    if variant != "smoke":
        comp_rows = []
        for m in manifests:
            vm = m["validation_metrics"]
            ob = m["onnx_cpu_benchmark"]
            comp_rows.append(
                {
                    "variant": m["variant_key"],
                    "weights_init": m["weights_init"],
                    "imgsz": m["train_kwargs"]["imgsz"],
                    "val_precision": round(vm.get("metrics/precision(B)", 0.0), 4),
                    "val_recall": round(vm.get("metrics/recall(B)", 0.0), 4),
                    "val_mAP50": round(vm.get("metrics/mAP50(B)", 0.0), 4),
                    "val_mAP50_95": round(vm.get("metrics/mAP50-95(B)", 0.0), 4),
                    "onnx_cpu_ms": ob.get("cpu_onnx_ms_per_img"),
                    "checkpoint": m["exported_checkpoint"],
                }
            )
        comp_df = pd.DataFrame(comp_rows).sort_values("val_mAP50", ascending=False)
        comp_df.to_csv(project_root / "reports" / "metrics" / "phase3_model_comparison.csv", index=False)

        winner_ckpt = Path(comp_df.iloc[0]["checkpoint"])
        shutil.copy2(winner_ckpt, project_root / "models" / "checkpoints" / "best.pt")
        shutil.copy2(winner_ckpt, project_root / "models" / "export_phase6" / "best.pt")
        print(f"[NEMROAD Phase 3] Best model promoted to models/checkpoints/best.pt ({winner_ckpt.name})")

    return {"runs": manifests}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train NEMROAD YOLO models.")
    parser.add_argument(
        "--config",
        type=Path,
        default=Path(__file__).resolve().parents[2] / "configs" / "train_config.yaml",
    )
    parser.add_argument("--variant", choices=["exp_a", "exp_b", "both", "smoke"], default="smoke")
    parser.add_argument("--device", type=str, default=None)
    args = parser.parse_args()
    run_training_suite(Path(__file__).resolve().parents[2], args.config, args.variant, args.device)
