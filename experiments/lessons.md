# NEMROAD — Distilled Experiment Lessons

## Lessons

- [2026-11-29] **India-Only D10 Deficit**: Subset India RDD2022 hanya memiliki 63 objek `D10` (Transverse Crack) pada kategori `official_only` (43 train / 12 val / 8 test). Memperluas dataset dengan subset RDD2022 lain yang relevan (`China_MotorBike` + `Czech`) melalui HTTP Range Request mengatasi defisit `D10` dan mengurangi risiko *domain shift* saat demo foto jalan Indonesia di Phase 6. Source: Phase 1 India audit.
- [2026-11-29] **Train Negative Ratio vs Val/Test Realism**: Menyimpan 59% gambar kosong di split Train menekan Recall YOLO; menurunkan rasio gambar kosong di Train ke ~15% sesuai praktik terbaik Ultralytics sekaligus mempertahankan 100% gambar kosong di Val & Test menjaga evaluasi *negative-sample FP rate* tetap ketat. Source: Phase 2 audit.
- [2026-11-29] **Road-Specific Augmentation Constraints**: Bounding box kerusakan mayoritas berada pada separuh bawah gambar (`y_center` 0,55–0,95) dan rasio aspek membedakan `D00` (vertikal) vs `D10` (horizontal). Oleh karena itu `flipud=0.0` dan `degrees=0.0` wajib dipertahankan. Source: Phase 1–2 spatial geometry EDA.
- [2026-11-29] **Notebook Variable Bug**: Error `KeyError: 'category'` pada versi awal notebook berasal dari merujuk `audit_df` (Phase 1) alih-alih `filter_audit_df` (Phase 2). Source: Phase 1–2 notebook audit.
- [2026-11-29] **Skewed Features in Clustering**: Fitur luas bbox dan rasio aspek miring kuat ke kanan; menguji `log1p + StandardScaler` dibandingkan raw `StandardScaler` serta mengecek stabilitas ARI lintas 10 seed memastikan kualitas cluster lebih teruji. Source: Phase 5 clustering analysis.

## Rules (hard-won)

- NEVER mutate raw archives or raw extracted XML/JPG files under `data/raw/`. Learned: 2026-11-29
- NEVER tune confidence thresholds on the Holdout Test Set; always sweep on Validation Set and lock into `inference_config.json`. Learned: 2026-11-29
- NEVER force 0-detection images into a K-Means damage cluster; route them explicitly to `"No Damage Detected"`. Learned: 2026-11-29
- NEVER label K-Means clusters as technical road severity levels without independent ground-truth severity validation. Learned: 2026-11-29
