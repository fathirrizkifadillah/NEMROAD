"""Upload validation and local disk image storage helpers."""

from __future__ import annotations

import io
import uuid
from pathlib import Path

import cv2
import numpy as np
from fastapi import HTTPException, UploadFile, status
from PIL import Image, ImageOps, UnidentifiedImageError

ALLOWED_CONTENT_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


async def read_and_validate_image(
    upload: UploadFile, max_bytes: int
) -> tuple[np.ndarray, int, int, bytes, str]:
    """Read uploaded image, validate size/format cleanly, fix EXIF orientation, and decode to BGR."""
    content = await upload.read()
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File gambar kosong.",
        )
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Ukuran file melebihi batas maksimum ({max_bytes // (1024 * 1024)} MB).",
        )

    ext = Path(upload.filename or "").suffix.lower()
    content_type = (upload.content_type or "").lower()
    if content_type not in ALLOWED_CONTENT_TYPES and ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Format gambar harus JPG, PNG, atau WebP.",
        )

    try:
        with Image.open(io.BytesIO(content)) as pil_img:
            pil_img = ImageOps.exif_transpose(pil_img)
            rgb = pil_img.convert("RGB")
            orig_w, orig_h = rgb.size
            bgr = cv2.cvtColor(np.array(rgb), cv2.COLOR_RGB2BGR)
            normalized_buf = io.BytesIO()
            out_ext = ALLOWED_CONTENT_TYPES.get(content_type, ".jpg" if ext not in ALLOWED_EXTENSIONS else ext)
            fmt = "PNG" if out_ext == ".png" else ("WEBP" if out_ext == ".webp" else "JPEG")
            save_kwargs = {"quality": 92} if fmt in {"JPEG", "WEBP"} else {}
            rgb.save(normalized_buf, format=fmt, **save_kwargs)
            return bgr, orig_w, orig_h, normalized_buf.getvalue(), out_ext
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File gambar tidak valid atau rusak.",
        ) from exc


def save_uploaded_image(uploads_dir: Path, analysis_id: str, ext: str, data: bytes) -> str:
    """Persist normalized uploaded image cleanly to uploads_dir and return stored filename."""
    uploads_dir.mkdir(parents=True, exist_ok=True)
    safe_suffix = ext if ext in ALLOWED_EXTENSIONS else ".jpg"
    stored_name = f"{analysis_id}_{uuid.uuid4().hex[:8]}{safe_suffix}"
    target_path = uploads_dir / stored_name
    target_path.write_bytes(data)
    return stored_name


def delete_stored_image(uploads_dir: Path, stored_filename: str) -> None:
    """Best-effort delete of stored upload file without path traversal."""
    safe_name = Path(stored_filename).name
    target = uploads_dir / safe_name
    if target.exists() and target.is_file():
        target.unlink()
