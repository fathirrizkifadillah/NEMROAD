"""Phase 2: Multi-Country Data Preparation & Preprocessing for NEMROAD.

Combines RDD2022 subsets: India + China_MotorBike + Czech.
Applies:
- Cleanroom filtering (4 official classes: D00, D10, D20, D40; quarantine mixed & extra_only)
- Exact MD5 duplicate check & grouped stratification by (country, rarest_class) -> 70/15/15 (seed=42)
- Upgrade #1: Controlled train negative-sample subsampling (~15% empty images in Train ONLY,
  while keeping 100% of empty images in Val and Test for strict FP-rate evaluation)
- Pascal VOC XML -> YOLO TXT conversion with 100% coordinate & count verification
- Generates configs/data.yaml, configs/data_colab.yaml, split manifests, and Phase 2 figures
"""

from __future__ import annotations

import hashlib
import json
import shutil
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Tuple

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
import yaml
from PIL import Image
from sklearn.model_selection import StratifiedShuffleSplit
from tqdm import tqdm

RANDOM_SEED = 42
TRAIN_NEGATIVE_TARGET_RATIO = 0.15  # ~15% background images in active Train set

OFFICIAL_CLASS_MAP: Dict[str, int] = {"D00": 0, "D10": 1, "D20": 2, "D40": 3}
ID_TO_CLASS: Dict[int, str] = {v: k for k, v in OFFICIAL_CLASS_MAP.items()}
OFFICIAL_CLASSES = set(OFFICIAL_CLASS_MAP.keys())
RARITY_PRIORITY = ["D10", "D20", "D00", "D40"]

COUNTRIES = [
    ("India", "india_extracted"),
    ("China_MotorBike", "china_motorbike_extracted"),
    ("Czech", "czech_extracted"),
]


def md5_file(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def parse_xml_annotation(
    country: str, xml_path: Path, image_dir: Path
) -> Tuple[Dict[str, object], List[Dict[str, object]]]:
    root = ET.parse(xml_path).getroot()
    filename = root.findtext("filename") or f"{xml_path.stem}.jpg"
    image_path = image_dir / filename
    image_exists = image_path.exists()

    img_w = img_h = None
    img_mode = img_format = None
    img_corrupt = False
    img_md5 = None
    img_size_kb = None

    if image_exists:
        img_size_kb = image_path.stat().st_size / 1024.0
        img_md5 = md5_file(image_path)
        try:
            with Image.open(image_path) as img:
                img.verify()
            with Image.open(image_path) as img:
                img_w, img_h = img.size
                img_mode = img.mode
                img_format = img.format
        except Exception:
            img_corrupt = True

    objects = root.findall("object")
    labels: List[str] = []
    boxes: List[Dict[str, object]] = []
    invalid_box_count = 0

    for obj in objects:
        label = obj.findtext("name")
        if not label:
            continue
        labels.append(label)
        bnd = obj.find("bndbox")
        if bnd is None or img_w is None or img_h is None:
            invalid_box_count += 1
            continue
        xmin = float(bnd.findtext("xmin"))
        ymin = float(bnd.findtext("ymin"))
        xmax = float(bnd.findtext("xmax"))
        ymax = float(bnd.findtext("ymax"))

        # Clamp tiny floating-point rounding only if within 1e-3 of image edge; reject true out-of-bounds
        if -1e-3 <= xmin < 0.0:
            xmin = 0.0
        if -1e-3 <= ymin < 0.0:
            ymin = 0.0
        if float(img_w) < xmax <= float(img_w) + 1e-3:
            xmax = float(img_w)
        if float(img_h) < ymax <= float(img_h) + 1e-3:
            ymax = float(img_h)

        valid_geom = (
            0.0 <= xmin < xmax <= float(img_w)
            and 0.0 <= ymin < ymax <= float(img_h)
        )
        if not valid_geom:
            invalid_box_count += 1

        boxes.append(
            {
                "country": country,
                "filename": filename,
                "xml_file": xml_path.name,
                "label": label,
                "is_official": label in OFFICIAL_CLASSES,
                "xmin": xmin,
                "ymin": ymin,
                "xmax": xmax,
                "ymax": ymax,
                "img_width": img_w,
                "img_height": img_h,
                "valid_geom": valid_geom,
            }
        )

    label_set = set(labels)
    official_count = sum(1 for lb in labels if lb in OFFICIAL_CLASSES)
    extra_count = sum(1 for lb in labels if lb not in OFFICIAL_CLASSES)

    if not labels:
        category = "empty"
        keep_status = "kept"
        exclusion_reason = "none (candidate_negative_sample)"
    elif label_set.issubset(OFFICIAL_CLASSES):
        category = "official_only"
        keep_status = "kept"
        exclusion_reason = "none"
    elif label_set.intersection(OFFICIAL_CLASSES):
        category = "mixed"
        keep_status = "quarantined"
        exclusion_reason = "contains_extra_non_official_labels_alongside_official"
    else:
        category = "extra_only"
        keep_status = "quarantined"
        exclusion_reason = "contains_only_non_official_labels"

    if not image_exists or img_corrupt or invalid_box_count > 0:
        keep_status = "quarantined"
        exclusion_reason = "integrity_failure"

    record = {
        "country": country,
        "stem": xml_path.stem,
        "filename": filename,
        "xml_file": xml_path.name,
        "source_image_path": str(image_path),
        "image_exists": image_exists,
        "image_corrupt": img_corrupt,
        "width": img_w,
        "height": img_h,
        "mode": img_mode,
        "format": img_format,
        "size_kb": round(img_size_kb, 3) if img_size_kb is not None else None,
        "image_md5": img_md5,
        "category": category,
        "status": keep_status,
        "exclusion_reason": exclusion_reason,
        "total_objects": len(labels),
        "official_objects": official_count,
        "extra_objects": extra_count,
        "invalid_boxes": invalid_box_count,
        "labels": ",".join(sorted(label_set)),
        "count_D00": labels.count("D00"),
        "count_D10": labels.count("D10"),
        "count_D20": labels.count("D20"),
        "count_D40": labels.count("D40"),
    }
    return record, boxes


def voc_to_yolo_box(
    xmin: float, ymin: float, xmax: float, ymax: float, img_w: int, img_h: int
) -> Tuple[float, float, float, float]:
    xc = ((xmin + xmax) / 2.0) / img_w
    yc = ((ymin + ymax) / 2.0) / img_h
    bw = (xmax - xmin) / img_w
    bh = (ymax - ymin) / img_h
    if not (0.0 <= xc <= 1.0 and 0.0 <= yc <= 1.0):
        raise ValueError(f"Center out of [0,1]: xc={xc}, yc={yc}")
    if not (0.0 < bw <= 1.0 and 0.0 < bh <= 1.0):
        raise ValueError(f"Width/height out of (0,1]: w={bw}, h={bh}")
    return xc, yc, bw, bh


def assign_strat_key(row: pd.Series) -> str:
    c = row["country"]
    if row["category"] == "empty":
        return f"{c}__empty"
    for cls in RARITY_PRIORITY:
        if row[f"count_{cls}"] > 0:
            return f"{c}__has_{cls}"
    return f"{c}__other"


def stratified_md5_split(
    kept_df: pd.DataFrame,
    train_ratio: float = 0.70,
    val_ratio: float = 0.15,
    test_ratio: float = 0.15,
    seed: int = RANDOM_SEED,
) -> pd.DataFrame:
    df = kept_df.copy().reset_index(drop=True)
    df["strat_key"] = df.apply(assign_strat_key, axis=1)

    # Collapse any ultra-rare stratum (<4 groups) to country__rare so StratifiedShuffleSplit never fails
    group_df = (
        df.groupby("image_md5", sort=True)
        .agg(strat_key=("strat_key", "first"), country=("country", "first"))
        .reset_index()
    )
    vc = group_df["strat_key"].value_counts()
    rare_keys = set(vc[vc < 4].index)
    if rare_keys:
        group_df["strat_key"] = group_df.apply(
            lambda r: f"{r['country']}__rare" if r["strat_key"] in rare_keys else r["strat_key"],
            axis=1,
        )

    sss1 = StratifiedShuffleSplit(n_splits=1, test_size=(val_ratio + test_ratio), random_state=seed)
    tr_idx, tmp_idx = next(sss1.split(group_df, group_df["strat_key"]))
    train_g = group_df.iloc[tr_idx]
    temp_g = group_df.iloc[tmp_idx].reset_index(drop=True)

    sss2 = StratifiedShuffleSplit(
        n_splits=1, test_size=(test_ratio / (val_ratio + test_ratio)), random_state=seed
    )
    val_idx, test_idx = next(sss2.split(temp_g, temp_g["strat_key"]))
    val_g = temp_g.iloc[val_idx]
    test_g = temp_g.iloc[test_idx]

    md5_map = {
        **{m: "train" for m in train_g["image_md5"]},
        **{m: "val" for m in val_g["image_md5"]},
        **{m: "test" for m in test_g["image_md5"]},
    }
    df["split"] = df["image_md5"].map(md5_map)
    assert df["split"].isna().sum() == 0
    return df


def apply_train_negative_subsampling(
    split_df: pd.DataFrame,
    target_neg_ratio: float = TRAIN_NEGATIVE_TARGET_RATIO,
    seed: int = RANDOM_SEED,
) -> pd.DataFrame:
    """Subsample empty negative images in TRAIN only so negatives are ~target_neg_ratio of Train.
    All Val and Test images (including all empty negatives) remain 100% active.
    """
    df = split_df.copy()
    df["active_in_yolo"] = True
    df["sampling_note"] = "included"

    train_pos = df[(df["split"] == "train") & (df["category"] == "official_only")]
    train_neg = df[(df["split"] == "train") & (df["category"] == "empty")]

    n_pos = len(train_pos)
    target_n_neg = int(round(n_pos * target_neg_ratio / (1.0 - target_neg_ratio)))

    if len(train_neg) > target_n_neg:
        # Stratified sample of empty train images proportional to each country's empty count
        rng = np.random.default_rng(seed)
        keep_indices: List[int] = []
        country_counts = train_neg["country"].value_counts()
        remaining = target_n_neg
        countries_sorted = sorted(country_counts.index)

        for idx_c, c in enumerate(countries_sorted):
            c_idx = train_neg[train_neg["country"] == c].index.to_numpy()
            if idx_c == len(countries_sorted) - 1:
                take = min(len(c_idx), remaining)
            else:
                take = min(len(c_idx), int(round(target_n_neg * len(c_idx) / len(train_neg))))
            chosen = rng.choice(c_idx, size=take, replace=False)
            keep_indices.extend(chosen.tolist())
            remaining -= take

        keep_set = set(keep_indices)
        drop_indices = [i for i in train_neg.index if i not in keep_set]
        df.loc[drop_indices, "active_in_yolo"] = False
        df.loc[drop_indices, "sampling_note"] = f"train_neg_subsampled_to_{int(target_neg_ratio*100)}pct"

    return df


def validate_yolo_dataset(
    yolo_root: Path,
    active_df: pd.DataFrame,
    expected_boxes_by_stem: Dict[str, int],
) -> Dict[str, object]:
    report: Dict[str, object] = {"splits": {}, "errors": []}
    seen_stems: Dict[str, set] = {}

    for sp in ["train", "val", "test"]:
        imgs = sorted((yolo_root / "images" / sp).glob("*.jpg"))
        lbls = sorted((yolo_root / "labels" / sp).glob("*.txt"))
        img_stems = {p.stem for p in imgs}
        lbl_stems = {p.stem for p in lbls}
        seen_stems[sp] = img_stems

        if img_stems != lbl_stems:
            report["errors"].append(f"{sp}: image-label stem mismatch")

        cls_counter = Counter()
        empty_files = total_boxes = invalid_lines = mismatch_cnt = 0
        for lp in lbls:
            txt = lp.read_text(encoding="utf-8").strip()
            lines = [ln for ln in txt.splitlines() if ln.strip()] if txt else []
            if not lines:
                empty_files += 1
            if len(lines) != expected_boxes_by_stem.get(lp.stem, -1):
                mismatch_cnt += 1
            for ln in lines:
                parts = ln.split()
                if len(parts) != 5:
                    invalid_lines += 1
                    continue
                cid = int(parts[0])
                xc, yc, bw, bh = map(float, parts[1:])
                if cid not in ID_TO_CLASS or not (0 <= xc <= 1 and 0 <= yc <= 1 and 0 < bw <= 1 and 0 < bh <= 1):
                    invalid_lines += 1
                else:
                    cls_counter[ID_TO_CLASS[cid]] += 1
                    total_boxes += 1

        if invalid_lines or mismatch_cnt:
            report["errors"].append(f"{sp}: invalid={invalid_lines}, mismatch={mismatch_cnt}")

        sp_sub = active_df[active_df["split"] == sp]
        report["splits"][sp] = {
            "images": len(imgs),
            "labels": len(lbls),
            "annotated_images": len(lbls) - empty_files,
            "empty_label_files": empty_files,
            "negative_ratio_pct": round(empty_files / max(1, len(lbls)) * 100.0, 2),
            "total_boxes": total_boxes,
            "class_counts": {c: cls_counter.get(c, 0) for c in ["D00", "D10", "D20", "D40"]},
            "country_counts": sp_sub["country"].value_counts().to_dict(),
            "invalid_lines": invalid_lines,
            "count_mismatches": mismatch_cnt,
        }

    md5_sets = {
        sp: set(active_df.loc[active_df["split"] == sp, "image_md5"])
        for sp in ["train", "val", "test"]
    }
    report["leakage_checks"] = {
        "stem_overlap_train_val": len(seen_stems["train"] & seen_stems["val"]),
        "stem_overlap_train_test": len(seen_stems["train"] & seen_stems["test"]),
        "stem_overlap_val_test": len(seen_stems["val"] & seen_stems["test"]),
        "md5_overlap_train_val": len(md5_sets["train"] & md5_sets["val"]),
        "md5_overlap_train_test": len(md5_sets["train"] & md5_sets["test"]),
        "md5_overlap_val_test": len(md5_sets["val"] & md5_sets["test"]),
    }
    if any(v > 0 for v in report["leakage_checks"].values()):
        report["errors"].append(f"Leakage detected: {report['leakage_checks']}")

    report["passed"] = len(report["errors"]) == 0
    return report


def generate_phase2_figures(
    manifest_df: pd.DataFrame,
    active_df: pd.DataFrame,
    yolo_boxes_df: pd.DataFrame,
    figures_dir: Path,
) -> None:
    figures_dir.mkdir(parents=True, exist_ok=True)
    sns.set_theme(style="whitegrid")
    plt.rcParams["savefig.dpi"] = 300

    # 1. Filtering breakdown per country
    fig, ax = plt.subplots(figsize=(10.5, 4.8))
    filt_piv = (
        manifest_df.groupby(["country", "category"])
        .size()
        .unstack(fill_value=0)
        .reindex(columns=["official_only", "empty", "mixed", "extra_only"], fill_value=0)
    )
    filt_piv.plot(
        kind="bar", stacked=True, color=["#4E79A7", "#59A14F", "#E15759", "#F28E2B"], ax=ax
    )
    ax.set_title("Phase 2.1 (NEMROAD): Hasil Filtering & Karantina per Negara")
    ax.set_xlabel("Subset Negara RDD2022")
    ax.set_ylabel("Jumlah Gambar")
    ax.tick_params(axis="x", rotation=0)
    ax.legend(["Official Only (Kept)", "Empty (Candidate Neg.)", "Mixed (Quarantined)", "Extra Only (Quarantined)"])
    plt.tight_layout()
    plt.savefig(figures_dir / "phase2_filtering_multicountry.png", bbox_inches="tight")
    plt.close(fig)

    # 2. Active YOLO splits (showing ~15% negative in train vs full val/test + class proportions)
    fig, axes = plt.subplots(1, 2, figsize=(13.5, 4.8))
    sp_order = ["train", "val", "test"]
    piv = (
        active_df.groupby(["split", "category"])
        .size()
        .unstack(fill_value=0)
        .reindex(sp_order)
    )
    piv[["official_only", "empty"]].plot(
        kind="bar", stacked=True, color=["#4E79A7", "#59A14F"], ax=axes[0]
    )
    axes[0].set_title("Dataset Aktif YOLO per Split (Train Neg. ~15%, Val/Test Utuh)")
    axes[0].set_xlabel("Split")
    axes[0].set_ylabel("Jumlah Gambar")
    axes[0].tick_params(axis="x", rotation=0)
    axes[0].legend(["Official Only", "Negative (Empty)"])
    for idx, sp in enumerate(sp_order):
        tot = int(piv.loc[sp].sum())
        axes[0].text(idx, tot + 60, f"{tot:,}", ha="center", va="bottom", fontsize=9)

    cls_rows = []
    for sp in sp_order:
        sub = active_df[active_df["split"] == sp]
        for c in ["D00", "D10", "D20", "D40"]:
            cls_rows.append({"Split": sp, "Class": c, "Boxes": int(sub[f"count_{c}"].sum())})
    cdf = pd.DataFrame(cls_rows)
    cdf["Share (%)"] = cdf["Boxes"] / cdf.groupby("Class")["Boxes"].transform("sum") * 100.0
    sns.barplot(data=cdf, x="Class", y="Share (%)", hue="Split", palette=["#4E79A7", "#F28E2B", "#E15759"], ax=axes[1])
    axes[1].axhline(70, color="#4E79A7", linestyle="--", alpha=0.4, linewidth=1)
    axes[1].axhline(15, color="#888888", linestyle="--", alpha=0.4, linewidth=1)
    axes[1].set_title("Proporsi Objek per Kelas pada Setiap Split (Target 70/15/15)")
    axes[1].set_xlabel("Kelas Resmi")
    axes[1].set_ylabel("Proporsi (%)")
    axes[1].set_ylim(0, 85)
    plt.tight_layout()
    plt.savefig(figures_dir / "phase2_split_stratification.png", bbox_inches="tight")
    plt.close(fig)

    # 3. Normalized YOLO bounding box scatter
    fig, axes = plt.subplots(1, 2, figsize=(12.5, 4.8))
    sns.scatterplot(data=yolo_boxes_df, x="x_center", y="y_center", hue="class_name", alpha=0.3, s=12, ax=axes[0])
    axes[0].invert_yaxis()
    axes[0].set_xlim(0, 1)
    axes[0].set_ylim(1, 0)
    axes[0].set_title("Sebaran Pusat Bounding Box Ternormalisasi (Multi-Country)")
    axes[0].set_xlabel("x_center (normalized)")
    axes[0].set_ylabel("y_center (normalized)")

    sns.scatterplot(data=yolo_boxes_df, x="width", y="height", hue="class_name", alpha=0.3, s=12, ax=axes[1])
    axes[1].set_xlim(0, 1)
    axes[1].set_ylim(0, 1)
    axes[1].set_title("Sebaran Lebar vs Tinggi Bounding Box Ternormalisasi")
    axes[1].set_xlabel("width (normalized)")
    axes[1].set_ylabel("height (normalized)")
    plt.tight_layout()
    plt.savefig(figures_dir / "phase2_yolo_bbox_validation.png", bbox_inches="tight")
    plt.close(fig)


def run_phase2_pipeline(project_root: Path) -> Dict[str, object]:
    raw_dir = project_root / "data" / "raw"
    interim_dir = project_root / "data" / "interim"
    yolo_root = project_root / "data" / "processed" / "yolo_nemroad_multicountry"
    configs_dir = project_root / "configs"
    reports_metrics = project_root / "reports" / "metrics"
    reports_figures = project_root / "reports" / "figures"

    for d in [interim_dir, configs_dir, reports_metrics, reports_figures]:
        d.mkdir(parents=True, exist_ok=True)

    records: List[Dict[str, object]] = []
    all_boxes: List[Dict[str, object]] = []

    for country, subdir in COUNTRIES:
        base = raw_dir / subdir / country / "train"
        img_dir = base / "images"
        xml_dir = base / "annotations" / "xmls"
        xml_files = sorted(xml_dir.glob("*.xml"))
        print(f"[Phase 2.1] Auditing {country}: {len(xml_files):,} XML-JPG pairs...")
        for xml_path in tqdm(xml_files, desc=f"Audit {country}"):
            rec, boxes = parse_xml_annotation(country, xml_path, img_dir)
            records.append(rec)
            all_boxes.extend(boxes)

    manifest_df = pd.DataFrame(records)
    manifest_df.to_csv(interim_dir / "filtering_manifest.csv", index=False)

    quarantine_df = manifest_df[manifest_df["status"] == "quarantined"].copy()
    quarantine_df.to_csv(interim_dir / "quarantine_manifest.csv", index=False)

    kept_df = manifest_df[manifest_df["status"] == "kept"].copy().reset_index(drop=True)
    dup_groups = int((kept_df.groupby("image_md5").size() > 1).sum())
    print(
        f"[Phase 2.1] Multi-Country Kept: {len(kept_df):,} "
        f"(official_only={(kept_df['category']=='official_only').sum():,}, "
        f"empty={(kept_df['category']=='empty').sum():,}) | "
        f"Quarantined: {len(quarantine_df):,} | Exact MD5 duplicate groups: {dup_groups}"
    )

    print("[Phase 2.4] Stratified MD5-grouped split (70/15/15, seed=42) + Train ~15% negative sampling...")
    split_df = stratified_md5_split(kept_df, 0.70, 0.15, 0.15, seed=RANDOM_SEED)
    split_df = apply_train_negative_subsampling(
        split_df, target_neg_ratio=TRAIN_NEGATIVE_TARGET_RATIO, seed=RANDOM_SEED
    )
    split_df.to_csv(interim_dir / "split_manifest.csv", index=False)

    active_df = split_df[split_df["active_in_yolo"]].copy().reset_index(drop=True)
    for sp in ["train", "val", "test"]:
        active_df[active_df["split"] == sp].to_csv(interim_dir / f"split_{sp}.csv", index=False)

    # Index official boxes by (country, filename)
    boxes_by_key: Dict[Tuple[str, str], List[Dict[str, object]]] = {}
    for b in all_boxes:
        if b["is_official"] and b["valid_geom"]:
            boxes_by_key.setdefault((b["country"], b["filename"]), []).append(b)

    if yolo_root.exists():
        shutil.rmtree(yolo_root)
    for sp in ["train", "val", "test"]:
        (yolo_root / "images" / sp).mkdir(parents=True, exist_ok=True)
        (yolo_root / "labels" / sp).mkdir(parents=True, exist_ok=True)

    print(f"[Phase 2.2] Writing {len(active_df):,} active images & YOLO labels...")
    yolo_box_rows: List[Dict[str, object]] = []
    expected_boxes_by_stem: Dict[str, int] = {}

    for _, row in tqdm(active_df.iterrows(), total=len(active_df), desc="Writing YOLO dataset"):
        sp = row["split"]
        fname = row["filename"]
        stem = row["stem"]
        src_img = Path(row["source_image_path"])
        dst_img = yolo_root / "images" / sp / fname
        dst_lbl = yolo_root / "labels" / sp / f"{stem}.txt"

        shutil.copy2(src_img, dst_img)

        fboxes = boxes_by_key.get((row["country"], fname), []) if row["category"] == "official_only" else []
        expected_boxes_by_stem[stem] = len(fboxes)

        lines: List[str] = []
        for b in fboxes:
            cid = OFFICIAL_CLASS_MAP[b["label"]]
            xc, yc, bw, bh = voc_to_yolo_box(
                b["xmin"], b["ymin"], b["xmax"], b["ymax"], b["img_width"], b["img_height"]
            )
            lines.append(f"{cid} {xc:.6f} {yc:.6f} {bw:.6f} {bh:.6f}")
            yolo_box_rows.append(
                {
                    "country": row["country"],
                    "split": sp,
                    "filename": fname,
                    "class_id": cid,
                    "class_name": b["label"],
                    "x_center": xc,
                    "y_center": yc,
                    "width": bw,
                    "height": bh,
                    "area_pct": bw * bh * 100.0,
                    "aspect_ratio": bw / bh,
                }
            )

        dst_lbl.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")

    yolo_boxes_df = pd.DataFrame(yolo_box_rows)
    yolo_boxes_df.to_csv(interim_dir / "yolo_ground_truth_boxes.csv", index=False)

    # Save data.yaml & data_colab.yaml
    data_yaml = {
        "path": str(yolo_root.resolve()),
        "train": "images/train",
        "val": "images/val",
        "test": "images/test",
        "nc": 4,
        "names": {0: "D00", 1: "D10", 2: "D20", 3: "D40"},
    }
    data_yaml_path = configs_dir / "data.yaml"
    with data_yaml_path.open("w", encoding="utf-8") as f:
        yaml.safe_dump(data_yaml, f, sort_keys=False)

    colab_yaml = dict(data_yaml)
    colab_yaml["path"] = "/content/NEMROAD/data/processed/yolo_nemroad_multicountry"
    with (configs_dir / "data_colab.yaml").open("w", encoding="utf-8") as f:
        yaml.safe_dump(colab_yaml, f, sort_keys=False)

    print("[Phase 2.7] Running strict final validation...")
    validation = validate_yolo_dataset(yolo_root, active_df, expected_boxes_by_stem)
    if not validation["passed"]:
        raise RuntimeError(f"Phase 2 validation FAILED: {validation['errors']}")

    print("[Phase 2] Generating Phase 2 figures...")
    generate_phase2_figures(manifest_df, active_df, yolo_boxes_df, reports_figures)

    # Export clean split summary CSV
    split_csv_rows = []
    for sp in ["train", "val", "test"]:
        s = validation["splits"][sp]
        split_csv_rows.append(
            {
                "Split": sp,
                "Images": s["images"],
                "Official_Only": s["annotated_images"],
                "Empty_Neg": s["empty_label_files"],
                "Neg_Ratio_Pct": s["negative_ratio_pct"],
                "Total_Boxes": s["total_boxes"],
                **s["class_counts"],
            }
        )
    pd.DataFrame(split_csv_rows).to_csv(reports_metrics / "phase2_split_summary.csv", index=False)

    summary = {
        "project": "NEMROAD",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "countries": [c for c, _ in COUNTRIES],
        "random_seed": RANDOM_SEED,
        "train_negative_target_ratio": TRAIN_NEGATIVE_TARGET_RATIO,
        "raw_total_xml": len(manifest_df),
        "raw_corrupt_images": int(manifest_df["image_corrupt"].sum()),
        "raw_missing_images": int((~manifest_df["image_exists"]).sum()),
        "raw_invalid_boxes": int(manifest_df["invalid_boxes"].sum()),
        "kept_total_before_train_neg_subsampling": len(kept_df),
        "active_total_in_yolo": len(active_df),
        "train_neg_subsampled_out": int((~split_df["active_in_yolo"]).sum()),
        "quarantined_total_images": len(quarantine_df),
        "kept_exact_md5_duplicate_groups": dup_groups,
        "active_official_boxes": len(yolo_boxes_df),
        "validation": validation,
        "data_yaml": str(data_yaml_path),
    }
    (reports_metrics / "phase2_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")

    print("\n=== NEMROAD PHASE 2 COMPLETED & VALIDATED ===")
    print(json.dumps(validation, indent=2))
    return summary


if __name__ == "__main__":
    run_phase2_pipeline(Path(__file__).resolve().parents[2])
