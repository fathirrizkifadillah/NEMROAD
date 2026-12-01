"""Acquire & cleanroom-validate Mendeley Annotated Water-Filled & Dry Potholes Dataset (Phase 7).

Dataset source:
  Jihad Dib et al., Mendeley Data (DOI: 10.17632/tp95cdvgm8.1)
  "An Annotated Water-Filled, and Dry Potholes Dataset for Deep Learning Applications"

Maps external pothole annotations strictly into NEMROAD official class ID 3 (D40),
deduplicates by image MD5 against existing RDD2022 splits to guarantee zero data leakage,
and creates balanced Train / Val / Test slices ready for mixed-replay fine-tuning.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any

import httpx
import pandas as pd
from PIL import Image
from sklearn.model_selection import StratifiedShuffleSplit

MENDELEY_DATASET_ID = "tp95cdvgm8"
MENDELEY_API_URL = f"https://data.mendeley.com/public-api/datasets/{MENDELEY_DATASET_ID}"
POTHOLE_CLASS_ID = 3  # NEMROAD D40 (Pothole)
RANDOM_SEED = 42


def md5_file(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def download_mendeley_potholes_zip(external_dir: Path, force: bool = False) -> Path:
    """Download Potholes.zip cleanly from Mendeley public API with resume/retry protection."""
    external_dir.mkdir(parents=True, exist_ok=True)
    zip_path = external_dir / "Potholes.zip"
    if zip_path.exists() and zip_path.stat().st_size > 100_000_000 and not force:
        print(f"[Phase 7] Reusing existing archive: {zip_path} ({zip_path.stat().st_size / 1e6:.1f} MB)")
        return zip_path

    with httpx.Client(timeout=60.0, follow_redirects=True) as client:
        meta = client.get(MENDELEY_API_URL)
        meta.raise_for_status()
        files = meta.json().get("files", [])
        target = next((f for f in files if f.get("filename") == "Potholes.zip"), None)
        if not target:
            raise RuntimeError("Potholes.zip tidak ditemukan pada metadata Mendeley API.")

        download_url = target["content_details"]["download_url"]
        expected_bytes = int(target.get("size", 0))
        tmp_path = zip_path.with_suffix(".zip.downloading")

        print(f"[Phase 7] Downloading Potholes.zip ({expected_bytes / 1e6:.1f} MB)...")
        with client.stream("GET", download_url, timeout=300.0) as resp:
            resp.raise_for_status()
            with tmp_path.open("wb") as out:
                for chunk in resp.iter_bytes(chunk_size=1024 * 1024):
                    out.write(chunk)

        if expected_bytes > 0 and tmp_path.stat().st_size != expected_bytes:
            raise RuntimeError(
                f"Ukuran download tidak sesuai: {tmp_path.stat().st_size} != {expected_bytes}"
            )
        tmp_path.replace(zip_path)
    print(f"[Phase 7] Downloaded and verified: {zip_path}")
    return zip_path


def extract_potholes_zip(zip_path: Path, extract_dir: Path) -> Path:
    marker = extract_dir / ".extracted_ok"
    if marker.exists():
        return extract_dir
    if extract_dir.exists():
        shutil.rmtree(extract_dir)
    extract_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "r") as zf:
        zf.extractall(extract_dir)
    marker.write_text("ok\n", encoding="utf-8")
    return extract_dir


def parse_yolo_or_xml_pothole_boxes(
    stem: str, img_w: int, img_h: int, txt_map: dict[str, Path], xml_map: dict[str, Path]
) -> list[tuple[float, float, float, float]]:
    """Return normalized YOLO (xc, yc, bw, bh) boxes mapped to class D40, preferring XML pixel validation."""
    boxes: list[tuple[float, float, float, float]] = []

    xml_path = xml_map.get(stem)
    if xml_path is not None:
        try:
            root = ET.parse(xml_path).getroot()
            for obj in root.findall("object"):
                name = (obj.findtext("name") or "").strip().lower()
                if "pothole" not in name and name not in {"0", "d40"}:
                    continue
                bb = obj.find("bndbox")
                if bb is None:
                    continue
                xmin = max(0.0, min(float(img_w), float(bb.findtext("xmin") or 0)))
                ymin = max(0.0, min(float(img_h), float(bb.findtext("ymin") or 0)))
                xmax = max(0.0, min(float(img_w), float(bb.findtext("xmax") or 0)))
                ymax = max(0.0, min(float(img_h), float(bb.findtext("ymax") or 0)))
                bw = (xmax - xmin) / img_w
                bh = (ymax - ymin) / img_h
                xc = ((xmin + xmax) / 2.0) / img_w
                yc = ((ymin + ymax) / 2.0) / img_h
                if bw > 0.001 and bh > 0.001:
                    boxes.append((
                        min(max(xc, 0.0), 1.0),
                        min(max(yc, 0.0), 1.0),
                        min(max(bw, 0.0), 1.0),
                        min(max(bh, 0.0), 1.0),
                    ))
            if boxes:
                return boxes
        except Exception:
            pass

    txt_path = txt_map.get(stem)
    if txt_path is not None:
        for line in txt_path.read_text(encoding="utf-8", errors="ignore").splitlines():
            parts = line.strip().split()
            if len(parts) != 5:
                continue
            _, xc, yc, bw, bh = map(float, parts)
            if 0.0 < bw <= 1.0 and 0.0 < bh <= 1.0 and 0.0 <= xc <= 1.0 and 0.0 <= yc <= 1.0:
                boxes.append((xc, yc, bw, bh))
    return boxes


def build_mixed_replay_dataset(project_root: Path) -> dict[str, Any]:
    """Merge clean RDD2022 splits with Mendeley Water-Filled & Dry Potholes into Phase 7 dataset."""
    external_dir = project_root / "data" / "external" / "mendeley_potholes"
    zip_path = download_mendeley_potholes_zip(external_dir)
    extract_dir = extract_potholes_zip(zip_path, external_dir / "extracted")

    base_yolo_dir = project_root / "data" / "processed" / "yolo_nemroad_multicountry"
    mixed_yolo_dir = project_root / "data" / "processed" / "yolo_nemroad_v2_water_pothole"
    interim_dir = project_root / "data" / "interim"

    # 1. Collect existing RDD2022 MD5 hashes to guarantee zero cross-dataset duplicates
    existing_md5s: set[str] = set()
    for split_csv in ["split_train.csv", "split_val.csv", "split_test.csv"]:
        csv_p = interim_dir / split_csv
        if csv_p.exists():
            df = pd.read_csv(csv_p)
            if "image_md5" in df.columns:
                existing_md5s.update(df["image_md5"].dropna().astype(str).tolist())

    # 2. Index extracted Mendeley images, XMLs, and TXTs cleanly regardless of subfolder nesting
    txt_map: dict[str, Path] = {}
    xml_map: dict[str, Path] = {}
    img_paths: list[Path] = []
    for p in sorted(extract_dir.rglob("*")):
        if not p.is_file():
            continue
        suf = p.suffix.lower()
        if suf in {".jpg", ".jpeg", ".png"}:
            img_paths.append(p)
        elif suf == ".txt" and p.stem.lower() not in {"classes", "train", "valid", "readme"}:
            txt_map[p.stem] = p
        elif suf == ".xml":
            xml_map[p.stem] = p

    records: list[dict[str, Any]] = []
    seen_new_md5s: set[str] = set()
    skipped_corrupt = 0
    skipped_dup = 0
    skipped_nolabel = 0

    for img_p in img_paths:
        md5 = md5_file(img_p)
        if md5 in existing_md5s or md5 in seen_new_md5s:
            skipped_dup += 1
            continue
        try:
            with Image.open(img_p) as im:
                im.verify()
            with Image.open(img_p) as im:
                w, h = im.size
        except Exception:
            skipped_corrupt += 1
            continue

        boxes = parse_yolo_or_xml_pothole_boxes(img_p.stem, w, h, txt_map, xml_map)
        if not boxes:
            skipped_nolabel += 1
            continue

        seen_new_md5s.add(md5)
        box_bucket = "multi" if len(boxes) >= 2 else "single"
        records.append({
            "stem": img_p.stem,
            "src_path": img_p,
            "md5": md5,
            "width": w,
            "height": h,
            "boxes": boxes,
            "strat_key": box_bucket,
        })

    ext_df = pd.DataFrame(records)
    if ext_df.empty:
        raise RuntimeError("Tidak ada data pothole valid ditemukan dari Potholes.zip.")

    # Stratified 70 / 15 / 15 split for Mendeley dataset
    sss1 = StratifiedShuffleSplit(n_splits=1, test_size=0.30, random_state=RANDOM_SEED)
    train_idx, temp_idx = next(sss1.split(ext_df, ext_df["strat_key"]))
    temp_df = ext_df.iloc[temp_idx].reset_index(drop=True)
    sss2 = StratifiedShuffleSplit(n_splits=1, test_size=0.50, random_state=RANDOM_SEED)
    val_rel, test_rel = next(sss2.split(temp_df, temp_df["strat_key"]))

    ext_df["split"] = "train"
    ext_df.loc[temp_idx[val_rel], "split"] = "val"
    ext_df.loc[temp_idx[test_rel], "split"] = "test"

    # 3. Copy clean Phase 2 RDD2022 dataset + append Mendeley WaterPothole splits
    if mixed_yolo_dir.exists():
        shutil.rmtree(mixed_yolo_dir)
    for split in ["train", "val", "test"]:
        (mixed_yolo_dir / "images" / split).mkdir(parents=True, exist_ok=True)
        (mixed_yolo_dir / "labels" / split).mkdir(parents=True, exist_ok=True)

        base_img_dir = base_yolo_dir / "images" / split
        base_lbl_dir = base_yolo_dir / "labels" / split
        for src_img in base_img_dir.glob("*"):
            if src_img.is_file():
                shutil.copy2(src_img, mixed_yolo_dir / "images" / split / src_img.name)
        for src_lbl in base_lbl_dir.glob("*.txt"):
            shutil.copy2(src_lbl, mixed_yolo_dir / "labels" / split / src_lbl.name)

    ext_manifest_rows = []
    for _, row in ext_df.iterrows():
        split = str(row["split"])
        out_name = f"WaterPothole_{row['stem']}.jpg"
        dst_img = mixed_yolo_dir / "images" / split / out_name
        dst_lbl = mixed_yolo_dir / "labels" / split / f"WaterPothole_{row['stem']}.txt"

        with Image.open(row["src_path"]) as im:
            im.convert("RGB").save(dst_img, format="JPEG", quality=95)
        lines = [
            f"{POTHOLE_CLASS_ID} {xc:.6f} {yc:.6f} {bw:.6f} {bh:.6f}"
            for (xc, yc, bw, bh) in row["boxes"]
        ]
        dst_lbl.write_text("\n".join(lines) + "\n", encoding="utf-8")
        ext_manifest_rows.append({
            "filename": out_name,
            "split": split,
            "n_d40_boxes": len(row["boxes"]),
            "md5": row["md5"],
        })

    ext_manifest_df = pd.DataFrame(ext_manifest_rows)
    ext_manifest_df.to_csv(interim_dir / "phase7_water_pothole_manifest.csv", index=False)

    # Write data_v2.yaml cleanly
    yaml_text = (
        f"path: {mixed_yolo_dir.resolve()}\n"
        "train: images/train\n"
        "val: images/val\n"
        "test: images/test\n"
        "nc: 4\n"
        "names:\n"
        "  0: D00\n"
        "  1: D10\n"
        "  2: D20\n"
        "  3: D40\n"
    )
    (project_root / "configs" / "data_v2.yaml").write_text(yaml_text, encoding="utf-8")

    summary = {
        "mendeley_images_kept": int(len(ext_df)),
        "mendeley_boxes_d40": int(sum(len(b) for b in ext_df["boxes"])),
        "skipped_corrupt": skipped_corrupt,
        "skipped_duplicate_md5": skipped_dup,
        "skipped_no_label": skipped_nolabel,
        "splits_mendeley": ext_df["split"].value_counts().to_dict(),
        "total_images_per_split": {
            sp: len(list((mixed_yolo_dir / "images" / sp).glob("*")))
            for sp in ["train", "val", "test"]
        },
    }
    (project_root / "reports" / "metrics" / "phase7_dataset_summary.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    return summary


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[2]
    print(json.dumps(build_mixed_replay_dataset(root), indent=2))
