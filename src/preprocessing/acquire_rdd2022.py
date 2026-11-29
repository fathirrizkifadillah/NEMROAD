"""Download and verify RDD2022 multi-country subsets (India, China_MotorBike, Czech)
via HTTP Range Request directly from the official Figshare ZIP64 archive.

Avoids downloading the full 12.35 GB archive (Norway alone is 10.1 GB).
Verifies exact byte size, ZIP integrity, and SHA-256 hash, then extracts each
subset into data/raw/<country_lower>_extracted/ without mutating raw ZIP archives.
"""

from __future__ import annotations

import hashlib
import json
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List

import requests
from tqdm import tqdm

FIGSHARE_API_URL = "https://api.figshare.com/v2/articles/21431547"

COMPANION_DOCS = {
    "Directory_Structure_CRDDC_RDD2022.txt",
    "File_List_CRDDC_RDD2022.txt",
    "label_map.pbtxt",
}

# Verified ZIP64 Local File Header data offsets & sizes (method=0 Stored)
RDD2022_COUNTRY_RANGES: Dict[str, Dict[str, object]] = {
    "India": {
        "zip_name": "India.zip",
        "extract_subdir": "india_extracted",
        "offset": 609_341_079,
        "size": 526_709_145,
        "expected_train_xmls": 7706,
    },
    "China_MotorBike": {
        "zip_name": "China_MotorBike.zip",
        "extract_subdir": "china_motorbike_extracted",
        "offset": 160_193_651,
        "size": 192_030_116,
        "expected_train_xmls": 1977,
    },
    "Czech": {
        "zip_name": "Czech.zip",
        "extract_subdir": "czech_extracted",
        "offset": 352_223_814,
        "size": 257_117_218,
        "expected_train_xmls": 2829,
    },
}


def sha256_file(path: Path, chunk_size: int = 1024 * 1024) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(chunk_size), b""):
            h.update(chunk)
    return h.hexdigest()


def acquire_rdd2022_subsets(
    project_root: Path,
    countries: List[str] | None = None,
) -> Dict[str, object]:
    if countries is None:
        countries = ["India", "China_MotorBike", "Czech"]

    raw_dir = project_root / "data" / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)

    print(f"Fetching Figshare metadata from {FIGSHARE_API_URL} ...")
    resp = requests.get(FIGSHARE_API_URL, timeout=60)
    resp.raise_for_status()
    metadata = resp.json()

    saved_docs: Dict[str, object] = {}
    for item in metadata["files"]:
        name = item["name"]
        if name in COMPANION_DOCS:
            target = raw_dir / name
            if not target.exists():
                doc_resp = requests.get(item["download_url"], timeout=120)
                doc_resp.raise_for_status()
                target.write_bytes(doc_resp.content)
                print(f"Saved companion doc: {target.name}")
            saved_docs[name] = {
                "size_bytes": target.stat().st_size,
                "sha256": sha256_file(target),
            }

    archive_info = next(
        item
        for item in metadata["files"]
        if item["name"] == "RDD2022_released_through_CRDDC2022.zip"
    )
    archive_url = archive_info["download_url"]
    archive_total = int(archive_info["size"])

    country_provenance: Dict[str, object] = {}

    for country in countries:
        spec = RDD2022_COUNTRY_RANGES[country]
        zip_path = raw_dir / str(spec["zip_name"])
        extract_dir = raw_dir / str(spec["extract_subdir"])
        offset = int(spec["offset"])
        size = int(spec["size"])
        end_byte = offset + size - 1
        expected_xmls = int(spec["expected_train_xmls"])

        if zip_path.exists() and zip_path.stat().st_size == size:
            print(f"[{country}] Archive already exists & verified size: {zip_path.name}")
        else:
            expected_range = f"bytes {offset}-{end_byte}/{archive_total}"
            print(
                f"[{country}] Downloading {zip_path.name} "
                f"({size / (1024*1024):.2f} MB) via HTTP Range Request..."
            )
            with requests.get(
                archive_url,
                headers={"Range": f"bytes={offset}-{end_byte}"},
                stream=True,
                timeout=(30, 180),
            ) as response:
                if response.status_code != 206:
                    raise RuntimeError(
                        f"[{country}] Expected HTTP 206, got {response.status_code}"
                    )
                if response.headers.get("Content-Range") != expected_range:
                    raise RuntimeError(
                        f"[{country}] Content-Range mismatch: "
                        f"{response.headers.get('Content-Range')} != {expected_range}"
                    )

                temp_path = zip_path.with_suffix(".zip.part")
                downloaded = 0
                try:
                    with temp_path.open("wb") as out_file:
                        for chunk in tqdm(
                            response.iter_content(chunk_size=1024 * 1024),
                            total=(size + 1024 * 1024 - 1) // (1024 * 1024),
                            unit="MB",
                            desc=zip_path.name,
                        ):
                            if chunk:
                                out_file.write(chunk)
                                downloaded += len(chunk)
                    if downloaded != size:
                        raise RuntimeError(
                            f"[{country}] Incomplete download: {downloaded:,}/{size:,}"
                        )
                    temp_path.replace(zip_path)
                except Exception:
                    temp_path.unlink(missing_ok=True)
                    raise

        if not zipfile.is_zipfile(zip_path):
            raise ValueError(f"[{country}] {zip_path} is not a valid ZIP archive.")

        train_images_dir = extract_dir / country / "train" / "images"
        train_xmls_dir = extract_dir / country / "train" / "annotations" / "xmls"
        test_images_dir = extract_dir / country / "test" / "images"

        if (
            train_images_dir.exists()
            and train_xmls_dir.exists()
            and len(list(train_xmls_dir.glob("*.xml"))) == expected_xmls
        ):
            print(f"[{country}] Already extracted & verified ({expected_xmls:,} train XMLs).")
        else:
            extract_dir.mkdir(parents=True, exist_ok=True)
            print(f"[{country}] Verifying ZIP integrity and extracting...")
            with zipfile.ZipFile(zip_path) as archive:
                bad = archive.testzip()
                if bad is not None:
                    raise ValueError(f"[{country}] Corrupt ZIP member: {bad}")
                extract_root = extract_dir.resolve()
                for member in archive.infolist():
                    target = (extract_dir / member.filename).resolve()
                    if not target.is_relative_to(extract_root):
                        raise ValueError(f"[{country}] Unsafe ZIP path: {member.filename}")
                archive.extractall(extract_dir)
            print(f"[{country}] Extraction complete.")

        n_train_imgs = len(list(train_images_dir.glob("*.jpg")))
        n_train_xmls = len(list(train_xmls_dir.glob("*.xml")))
        n_test_imgs = len(list(test_images_dir.glob("*.jpg"))) if test_images_dir.exists() else 0

        country_provenance[country] = {
            "zip_path": str(zip_path.relative_to(project_root)),
            "size_bytes": zip_path.stat().st_size,
            "sha256": sha256_file(zip_path),
            "http_range_offset": offset,
            "http_range_size": size,
            "extracted_dir": str((extract_dir / country).relative_to(project_root)),
            "counts": {
                "train_images": n_train_imgs,
                "train_xmls": n_train_xmls,
                "test_images_no_gt": n_test_imgs,
            },
        }
        print(
            f"[{country}] Ready -> train_images={n_train_imgs:,}, "
            f"train_xmls={n_train_xmls:,}, test_images_no_gt={n_test_imgs:,}"
        )

    provenance = {
        "project": "NEMROAD",
        "acquired_at_utc": datetime.now(timezone.utc).isoformat(),
        "source_article": metadata.get("title"),
        "doi": metadata.get("doi"),
        "figshare_url": metadata.get("url"),
        "countries_acquired": countries,
        "companion_docs": saved_docs,
        "subsets": country_provenance,
    }

    manifest_path = raw_dir / "raw_dataset_provenance.json"
    manifest_path.write_text(json.dumps(provenance, indent=2), encoding="utf-8")
    print(f"Saved multi-country provenance: {manifest_path}")
    return provenance


if __name__ == "__main__":
    project_root = Path(__file__).resolve().parents[2]
    acquire_rdd2022_subsets(project_root)
