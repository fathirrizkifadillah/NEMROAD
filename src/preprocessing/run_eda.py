"""Phase 1 & Phase 1B: Comprehensive Reproducible EDA for NEMROAD (RDD2022).

Reproduces and archives ALL Phase 1 India EDA tables (CSV) and figures (300 DPI PNG),
plus Multi-Country Expansion EDA (India + China_MotorBike + Czech) demonstrating the
empirical justification for resolving the India D10 (Transverse Crack) deficit.
"""

from __future__ import annotations

import json
import random
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List

import cv2
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from PIL import Image
from tqdm import tqdm

RANDOM_SEED = 42
OFFICIAL_CLASSES = {"D00", "D10", "D20", "D40"}
COUNTRIES = [
    ("India", "india_extracted"),
    ("China_MotorBike", "china_motorbike_extracted"),
    ("Czech", "czech_extracted"),
]


def audit_country(raw_dir: Path, country: str, subdir: str) -> Dict[str, object]:
    base = raw_dir / subdir / country
    img_dir = base / "train" / "images"
    xml_dir = base / "train" / "annotations" / "xmls"
    test_dir = base / "test" / "images"

    if not img_dir.exists() or not xml_dir.exists():
        raise FileNotFoundError(f"[{country}] Missing extracted train dirs under {base}")

    xml_files = sorted(xml_dir.glob("*.xml"))
    train_imgs = sorted(img_dir.glob("*.jpg"))
    test_imgs = sorted(test_dir.glob("*.jpg")) if test_dir.exists() else []

    class_counts = Counter()
    invalid_xml = 0
    corrupt_imgs = 0
    bbox_validation = Counter()

    image_rows: List[Dict[str, object]] = []
    group_rows: List[Dict[str, object]] = []
    bbox_rows: List[Dict[str, object]] = []

    for xml_path in tqdm(xml_files, desc=f"EDA {country}"):
        try:
            root = ET.parse(xml_path).getroot()
        except ET.ParseError:
            invalid_xml += 1
            continue

        fname = root.findtext("filename") or f"{xml_path.stem}.jpg"
        img_path = img_dir / fname
        if not img_path.exists():
            bbox_validation["missing_image"] += 1
            continue

        try:
            with Image.open(img_path) as im:
                iw, ih = im.size
                im_fmt = im.format
                im_mode = im.mode
        except Exception:
            corrupt_imgs += 1
            continue

        size_kb = img_path.stat().st_size / 1024.0
        image_rows.append(
            {
                "country": country,
                "filename": fname,
                "width": iw,
                "height": ih,
                "format": im_fmt,
                "mode": im_mode,
                "size_kb": round(size_kb, 3),
            }
        )

        objects = root.findall("object")
        labels = [o.findtext("name") for o in objects if o.findtext("name")]
        class_counts.update(labels)

        off_cnt = sum(1 for lb in labels if lb in OFFICIAL_CLASSES)
        ext_cnt = sum(1 for lb in labels if lb not in OFFICIAL_CLASSES)

        if not labels:
            grp = "No objects"
        elif off_cnt and ext_cnt:
            grp = "Mixed official + extra"
        elif off_cnt:
            grp = "Official only"
        else:
            grp = "Extra only"

        group_rows.append(
            {
                "country": country,
                "filename": fname,
                "xml_file": xml_path.name,
                "total_objects": len(labels),
                "official_objects": off_cnt,
                "extra_objects": ext_cnt,
                "group": grp,
            }
        )

        for obj in objects:
            lb = obj.findtext("name")
            bnd = obj.find("bndbox")
            if not lb or bnd is None:
                bbox_validation["missing_bbox"] += 1
                continue
            xmin = float(bnd.findtext("xmin"))
            ymin = float(bnd.findtext("ymin"))
            xmax = float(bnd.findtext("xmax"))
            ymax = float(bnd.findtext("ymax"))
            if xmin >= xmax or ymin >= ymax:
                bbox_validation["invalid_geometry"] += 1
                continue
            if xmin < 0 or ymin < 0 or xmax > iw or ymax > ih:
                bbox_validation["out_of_bounds"] += 1
                continue
            bbox_validation["valid"] += 1
            bw = xmax - xmin
            bh = ymax - ymin
            area_pct = (bw * bh) / float(iw * ih) * 100.0
            bbox_rows.append(
                {
                    "country": country,
                    "filename": fname,
                    "class": lb,
                    "is_official": lb in OFFICIAL_CLASSES,
                    "xmin": xmin,
                    "ymin": ymin,
                    "xmax": xmax,
                    "ymax": ymax,
                    "image_width": iw,
                    "image_height": ih,
                    "bbox_width": bw,
                    "bbox_height": bh,
                    "bbox_area": bw * bh,
                    "area_percentage": area_pct,
                    "aspect_ratio": bw / bh,
                }
            )

    return {
        "country": country,
        "img_dir": img_dir,
        "xml_dir": xml_dir,
        "train_images_count": len(train_imgs),
        "train_xmls_count": len(xml_files),
        "test_images_no_gt_count": len(test_imgs),
        "invalid_xml": invalid_xml,
        "corrupt_images": corrupt_imgs,
        "class_counts": dict(class_counts),
        "bbox_validation": dict(bbox_validation),
        "image_df": pd.DataFrame(image_rows),
        "group_df": pd.DataFrame(group_rows),
        "bbox_df": pd.DataFrame(bbox_rows),
    }


def save_sample_grid(
    pairs: List[tuple],
    title: str,
    out_path: Path,
    draw_boxes: bool = True,
) -> None:
    if not pairs:
        return
    n = min(6, len(pairs))
    fig, axes = plt.subplots(2, 3, figsize=(15, 9))
    axes = axes.flatten()
    for ax, item in zip(axes, pairs[:n]):
        img_path, xml_path, tag = item
        img = cv2.imread(str(img_path))
        img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        if draw_boxes and xml_path is not None:
            root = ET.parse(xml_path).getroot()
            for obj in root.findall("object"):
                bnd = obj.find("bndbox")
                if bnd is None:
                    continue
                x1 = int(float(bnd.findtext("xmin")))
                y1 = int(float(bnd.findtext("ymin")))
                x2 = int(float(bnd.findtext("xmax")))
                y2 = int(float(bnd.findtext("ymax")))
                lb = obj.findtext("name", default="?")
                cv2.rectangle(img, (x1, y1), (x2, y2), (220, 45, 45), 2)
                cv2.putText(
                    img,
                    lb,
                    (x1, max(y1 - 6, 16)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.55,
                    (220, 45, 45),
                    2,
                )
        ax.imshow(img)
        ax.set_title(f"{tag}: {img_path.name}", fontsize=9)
        ax.axis("off")
    for ax in axes[n:]:
        ax.axis("off")
    fig.suptitle(title, fontsize=13, y=1.01)
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches="tight")
    plt.close(fig)


def run_full_eda(project_root: Path) -> Dict[str, object]:
    random.seed(RANDOM_SEED)
    np.random.seed(RANDOM_SEED)

    raw_dir = project_root / "data" / "raw"
    metrics_dir = project_root / "reports" / "metrics"
    figures_dir = project_root / "reports" / "figures"
    metrics_dir.mkdir(parents=True, exist_ok=True)
    figures_dir.mkdir(parents=True, exist_ok=True)

    sns.set_theme(style="whitegrid")
    plt.rcParams["savefig.dpi"] = 300

    audits = {}
    for country, subdir in COUNTRIES:
        audits[country] = audit_country(raw_dir, country, subdir)

    # =========================================================================
    # PHASE 1: INDIA EDA (Saved CSVs & Figures)
    # =========================================================================
    ind = audits["India"]
    ind_img_df = ind["image_df"]
    ind_grp_df = ind["group_df"]
    ind_bbox_df = ind["bbox_df"]

    ind_inv_df = pd.DataFrame(
        [
            {"Metric": "Training images", "Value": ind["train_images_count"]},
            {"Metric": "Training XML files", "Value": ind["train_xmls_count"]},
            {"Metric": "Test images (without XML)", "Value": ind["test_images_no_gt_count"]},
            {"Metric": "Invalid XML files", "Value": ind["invalid_xml"]},
            {"Metric": "Corrupt training images", "Value": ind["corrupt_images"]},
            {"Metric": "Total annotated objects", "Value": len(ind_bbox_df)},
            {"Metric": "Valid bounding boxes", "Value": ind["bbox_validation"].get("valid", 0)},
            {"Metric": "Empty XML files", "Value": int((ind_grp_df["group"] == "No objects").sum())},
        ]
    )
    ind_inv_df.to_csv(metrics_dir / "eda_india_inventory.csv", index=False)

    ind_cls_df = (
        pd.DataFrame(ind["class_counts"].items(), columns=["Class", "Object_Count"])
        .sort_values("Object_Count", ascending=False)
        .reset_index(drop=True)
    )
    ind_cls_df["Percentage"] = (ind_cls_df["Object_Count"] / ind_cls_df["Object_Count"].sum() * 100).round(2)
    ind_cls_df["Is_Official"] = ind_cls_df["Class"].isin(OFFICIAL_CLASSES)
    ind_cls_df.to_csv(metrics_dir / "eda_india_class_distribution.csv", index=False)

    group_order = ["Official only", "Mixed official + extra", "Extra only", "No objects"]
    ind_grp_sum = (
        ind_grp_df["group"]
        .value_counts()
        .reindex(group_order, fill_value=0)
        .rename_axis("Group")
        .reset_index(name="Images")
    )
    ind_grp_sum["Percentage"] = (ind_grp_sum["Images"] / len(ind_grp_df) * 100).round(2)
    ind_grp_sum.to_csv(metrics_dir / "eda_india_annotation_groups.csv", index=False)

    ind_dim_df = (
        ind_img_df.groupby(["width", "height"]).size().reset_index(name="count").sort_values("count", ascending=False)
    )
    ind_dim_df.to_csv(metrics_dir / "eda_india_image_dimensions.csv", index=False)
    ind_img_df["size_kb"].describe().round(3).to_frame("size_kb").to_csv(
        metrics_dir / "eda_india_image_filesize_stats.csv"
    )
    ind_bbox_df[["bbox_width", "bbox_height", "bbox_area", "area_percentage", "aspect_ratio"]].describe().round(3).to_csv(
        metrics_dir / "eda_india_bbox_stats_overall.csv"
    )
    ind_bbox_df.groupby("class")["area_percentage"].describe().round(3).to_csv(
        metrics_dir / "eda_india_bbox_stats_by_class.csv"
    )

    # Phase 1 India Figures
    fig, ax = plt.subplots(figsize=(10, 5))
    palette_off = ["#4E79A7" if o else "#B0B8C1" for o in ind_cls_df["Is_Official"]]
    bars = ax.bar(ind_cls_df["Class"], ind_cls_df["Object_Count"], color=palette_off)
    ax.bar_label(bars, fmt="%d", padding=3)
    ax.set_title("Phase 1 (India): Distribusi Jumlah Objek per Kelas (Biru=Resmi, Abu=Tambahan)")
    ax.set_xlabel("Label Kelas")
    ax.set_ylabel("Jumlah Objek")
    plt.tight_layout()
    plt.savefig(figures_dir / "eda_india_class_distribution.png", bbox_inches="tight")
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(9.5, 4.8))
    bars = ax.bar(ind_grp_sum["Group"], ind_grp_sum["Images"], color=["#4E79A7", "#E15759", "#F28E2B", "#59A14F"])
    ax.bar_label(bars, fmt="%d", padding=3)
    ax.set_title("Phase 1 (India): Pengelompokan Gambar Berdasarkan Jenis Anotasi")
    ax.set_ylabel("Jumlah Gambar")
    ax.tick_params(axis="x", rotation=12)
    plt.tight_layout()
    plt.savefig(figures_dir / "eda_india_annotation_groups.png", bbox_inches="tight")
    plt.close(fig)

    fig, axes = plt.subplots(1, 2, figsize=(12.5, 4.5))
    dim_plot = ind_dim_df.assign(dim=ind_dim_df["width"].astype(str) + "x" + ind_dim_df["height"].astype(str))
    sns.barplot(data=dim_plot, x="dim", y="count", color="#4E79A7", ax=axes[0])
    axes[0].set_title("Resolusi Gambar Training (India)")
    axes[0].set_xlabel("Resolusi (px)")
    axes[0].set_ylabel("Jumlah Gambar")
    sns.histplot(ind_img_df["size_kb"], bins=30, color="#59A14F", ax=axes[1])
    axes[1].set_title("Distribusi Ukuran File Gambar (India)")
    axes[1].set_xlabel("Ukuran File (KB)")
    axes[1].set_ylabel("Frekuensi")
    plt.tight_layout()
    plt.savefig(figures_dir / "eda_india_image_dimensions_and_sizes.png", bbox_inches="tight")
    plt.close(fig)

    fig, axes = plt.subplots(1, 2, figsize=(13.5, 4.8))
    sns.histplot(data=ind_bbox_df, x="area_percentage", bins=40, color="#4E79A7", ax=axes[0])
    axes[0].set_title("Distribusi Luas Bounding Box (India)")
    axes[0].set_xlabel("Luas Bounding Box (% Luas Gambar)")
    axes[0].set_ylabel("Jumlah Objek")
    sns.boxplot(data=ind_bbox_df, x="class", y="area_percentage", showfliers=False, color="#8FB1CC", ax=axes[1])
    axes[1].set_title("Luas Bounding Box Menurut Kelas (India, Tanpa Outlier)")
    axes[1].set_xlabel("Kelas")
    axes[1].set_ylabel("Luas (% Luas Gambar)")
    plt.tight_layout()
    plt.savefig(figures_dir / "eda_india_bbox_area_analysis.png", bbox_inches="tight")
    plt.close(fig)

    # Visual sample grids (India annotated & empty)
    ind_off_files = ind_grp_df[ind_grp_df["group"] == "Official only"]["filename"].tolist()
    ind_emp_files = ind_grp_df[ind_grp_df["group"] == "No objects"]["filename"].tolist()
    rng = random.Random(RANDOM_SEED)
    ann_pairs = [
        (ind["img_dir"] / fn, ind["xml_dir"] / f"{Path(fn).stem}.xml", "India")
        for fn in rng.sample(ind_off_files, min(6, len(ind_off_files)))
    ]
    emp_pairs = [
        (ind["img_dir"] / fn, None, "Empty XML")
        for fn in rng.sample(ind_emp_files, min(6, len(ind_emp_files)))
    ]
    save_sample_grid(ann_pairs, "Phase 1 (India): Sampel Gambar Beranotasi Resmi", figures_dir / "eda_india_annotated_samples.png", draw_boxes=True)
    save_sample_grid(emp_pairs, "Phase 1 (India): Sampel Gambar XML Kosong (Kandidat Negative)", figures_dir / "eda_india_empty_samples.png", draw_boxes=False)

    # =========================================================================
    # PHASE 1B: MULTI-COUNTRY EXPANSION EDA (India + China_MotorBike + Czech)
    # =========================================================================
    all_img_df = pd.concat([audits[c]["image_df"] for c, _ in COUNTRIES], ignore_index=True)
    all_grp_df = pd.concat([audits[c]["group_df"] for c, _ in COUNTRIES], ignore_index=True)
    all_bbox_df = pd.concat([audits[c]["bbox_df"] for c, _ in COUNTRIES], ignore_index=True)

    mc_inv_rows = []
    for c, _ in COUNTRIES:
        a = audits[c]
        gdf = a["group_df"]
        bdf = a["bbox_df"]
        off_only_files = set(gdf[gdf["group"] == "Official only"]["filename"])
        bdf_off_only = bdf[bdf["filename"].isin(off_only_files)]
        mc_inv_rows.append(
            {
                "Country": c,
                "Train_Images": a["train_images_count"],
                "Test_Images_NoGT": a["test_images_no_gt_count"],
                "Official_Only_Images": int((gdf["group"] == "Official only").sum()),
                "Mixed_Images": int((gdf["group"] == "Mixed official + extra").sum()),
                "Extra_Only_Images": int((gdf["group"] == "Extra only").sum()),
                "Empty_Images": int((gdf["group"] == "No objects").sum()),
                "Corrupt_Images": a["corrupt_images"],
                "Invalid_BBoxes": sum(v for k, v in a["bbox_validation"].items() if k != "valid"),
                "OfficialOnly_D00": int((bdf_off_only["class"] == "D00").sum()),
                "OfficialOnly_D10": int((bdf_off_only["class"] == "D10").sum()),
                "OfficialOnly_D20": int((bdf_off_only["class"] == "D20").sum()),
                "OfficialOnly_D40": int((bdf_off_only["class"] == "D40").sum()),
                "OfficialOnly_Total_Boxes": len(bdf_off_only),
            }
        )
    mc_inv_df = pd.DataFrame(mc_inv_rows)
    mc_inv_df.to_csv(metrics_dir / "eda_multicountry_inventory.csv", index=False)

    mc_cls_df = (
        all_bbox_df[all_bbox_df["is_official"]]
        .groupby(["country", "class"])
        .size()
        .reset_index(name="Object_Count")
    )
    mc_cls_df.to_csv(metrics_dir / "eda_multicountry_official_class_distribution.csv", index=False)

    mc_res_df = (
        all_img_df.groupby(["country", "width", "height"])
        .size()
        .reset_index(name="Image_Count")
        .sort_values(["country", "Image_Count"], ascending=[True, False])
    )
    mc_res_df.to_csv(metrics_dir / "eda_multicountry_resolutions.csv", index=False)

    mc_bbox_stats = (
        all_bbox_df[all_bbox_df["is_official"]]
        .groupby(["country", "class"])[["area_percentage", "aspect_ratio"]]
        .agg(["count", "mean", "median", "std"])
        .round(3)
    )
    mc_bbox_stats.to_csv(metrics_dir / "eda_multicountry_bbox_stats.csv")

    # Multi-country Figures
    fig, axes = plt.subplots(1, 2, figsize=(13.5, 4.8))
    plot_mc = mc_inv_df.melt(
        id_vars="Country",
        value_vars=["OfficialOnly_D00", "OfficialOnly_D10", "OfficialOnly_D20", "OfficialOnly_D40"],
        var_name="Class",
        value_name="Boxes",
    )
    plot_mc["Class"] = plot_mc["Class"].str.replace("OfficialOnly_", "", regex=False)
    sns.barplot(data=plot_mc, x="Class", y="Boxes", hue="Country", palette=["#4E79A7", "#F28E2B", "#59A14F"], ax=axes[0])
    axes[0].set_title("Distribusi Box Resmi (Official-Only) per Negara")
    axes[0].set_xlabel("Kelas Resmi")
    axes[0].set_ylabel("Jumlah Bounding Box")

    # Comparison India-only vs Combined (highlighting D10 gain!)
    ind_totals = mc_inv_df[mc_inv_df["Country"] == "India"][
        ["OfficialOnly_D00", "OfficialOnly_D10", "OfficialOnly_D20", "OfficialOnly_D40"]
    ].iloc[0]
    comb_totals = mc_inv_df[
        ["OfficialOnly_D00", "OfficialOnly_D10", "OfficialOnly_D20", "OfficialOnly_D40"]
    ].sum()
    comp_df = pd.DataFrame(
        {
            "Class": ["D00", "D10", "D20", "D40"] * 2,
            "Boxes": list(ind_totals.values) + list(comb_totals.values),
            "Scope": ["India Only"] * 4 + ["Multi-Country (India+China_MB+Czech)"] * 4,
        }
    )
    sns.barplot(data=comp_df, x="Class", y="Boxes", hue="Scope", palette=["#9AAFC2", "#2C5F8A"], ax=axes[1])
    for container in axes[1].containers:
        axes[1].bar_label(container, fmt="%d", padding=2, fontsize=8)
    axes[1].set_title("Dampak Perluasan Multi-Country (Khususnya Perbaikan Defisit D10)")
    axes[1].set_xlabel("Kelas Resmi")
    axes[1].set_ylabel("Jumlah Bounding Box")
    plt.tight_layout()
    plt.savefig(figures_dir / "eda_multicountry_class_comparison.png", bbox_inches="tight")
    plt.close(fig)

    # Multi-country visual samples (2 from each country)
    mc_pairs = []
    for c, _ in COUNTRIES:
        a = audits[c]
        off_fns = a["group_df"][a["group_df"]["group"] == "Official only"]["filename"].tolist()
        for fn in rng.sample(off_fns, min(2, len(off_fns))):
            mc_pairs.append((a["img_dir"] / fn, a["xml_dir"] / f"{Path(fn).stem}.xml", c))
    save_sample_grid(
        mc_pairs,
        "Phase 1B (Multi-Country): Sampel Anotasi India, China_MotorBike, dan Czech",
        figures_dir / "eda_multicountry_annotated_samples.png",
        draw_boxes=True,
    )

    summary = {
        "project": "NEMROAD",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "india_summary": ind_inv_df.to_dict(orient="records"),
        "multicountry_inventory": mc_inv_rows,
        "d10_gain": {
            "india_only_official_d10": int(ind_totals["OfficialOnly_D10"]),
            "multicountry_official_d10": int(comb_totals["OfficialOnly_D10"]),
            "multiplier": round(
                float(comb_totals["OfficialOnly_D10"]) / max(1, int(ind_totals["OfficialOnly_D10"])),
                2,
            ),
        },
    }
    (metrics_dir / "eda_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print("\n=== NEMROAD FULL EDA COMPLETED ===")
    print(mc_inv_df.to_string(index=False))
    print(f"D10 gain: {summary['d10_gain']}")
    return summary


if __name__ == "__main__":
    run_full_eda(Path(__file__).resolve().parents[2])
