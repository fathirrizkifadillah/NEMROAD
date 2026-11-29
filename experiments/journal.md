# NEMROAD — Experiment Journal

Log eksperimen berurutan mengikuti prinsip *hypothesis-first* (`ml-experiment`) dan provenance tracking (`experiment-provenance-ledger`).

---

### 2026-11-29 19:58 — EXP-001 (NEMROAD): Multi-Country RDD2022 Expansion (`India + China_MotorBike + Czech`) & 15% Train Negative Sampling

**Status**: COMPLETED

**Hypothesis**:
Perluasan dataset menggunakan `China_MotorBike` (1.977 XML) + `Czech` (2.829 XML) dari arsip resmi RDD2022 yang sama via HTTP Range Request + subsampling negative samples khusus Train menjadi 15% (Val/Test utuh) akan mengatasi defisit ekstrem `D10` di India (63 box), menjaga stratifikasi 70/15/15 lintas negara dan kelas, dan bebas data leakage.

**Actual outcome**:
- Total `12.512` gambar mentah teraudit (`0` corrupt, `0` invalid bbox): `5.555` `official_only` (`11.741` box resmi), `5.678` `empty`, `1.279` dikarantina (`674` mixed, `605` extra-only).
- **`D10` meningkat 22,16×** dari `63` box (India-only) menjadi **`1.396` box** (`981` train / `207` val / `208` test).
- Dataset aktif YOLO: Train `4.574` (`15,0%` neg), Val `1.685` (`50,5%` neg), Test `1.685` (`50,6%` neg).
- `split_leakage_probe.py`: `overlap_count = 0` (`no_obvious_leakage`).

**Delta**: Melampaui ekspektasi — proporsi tiap kelas di Train/Val/Test tepat di 70/15/15 dengan peningkatan `D10` 22,16×.
**Learning**: Kombinasi `India` (jalan tropis, D40/D20) + `China_MotorBike` (close-up motor/HP, D00/D10) + `Czech` (dashcam bersih, D00/D10) melengkapi satu sama lain secara alami.
**Next**: Verifikasi Phase 3 (smoke + ONNX CPU benchmark) dan Phase 5 multi-country clustering (`EXP-002`).

---

### 2026-11-29 20:12 — EXP-002 (NEMROAD): Phase 5 Multi-Country Clustering (`Raw` vs `log1p` Ablation + 10-Seed ARI)

**Status**: COMPLETED

**Hypothesis**:
Menguji `log1p + StandardScaler` vs `Raw StandardScaler` pada 5.555 gambar `official_only` multi-country akan mengungkap apakah kompresi skewness meningkatkan pemisahan cluster K-Means, serta mengecek stabilitas cluster lintas 10 random seed dengan ARI.

**Actual outcome**:
- **Hasil ablasi:** `Raw StandardScaler` mengungguli `log1p + StandardScaler` (mean Silhouette `k=4..6`: `0.4232` vs `0.3783`).
- **`k=6` terpilih:** Silhouette = `0.4569`, Calinski-Harabasz = `2375.82`, Davies-Bouldin = `0.9418`.
- **Stabilitas 10-Seed ARI:** `mean = 1.0000`, `min = 1.0000`, `std = 0.0000`.
- **DBSCAN (`eps=1.6`):** secara independen menemukan `6` cluster (noise `0.43%`, non-noise Silhouette `0.4230`).
- Kontrak `"No Damage Detected"` untuk gambar 0-deteksi lolos self-test.

**Delta**: Berbeda dari dugaan awal (`log1p` justru menurunkan Silhouette) — pembuktian empiris menunjukkan perbedaan skala luas `D20` dan rasio aspek `D10` adalah sinyal pembeda utama.
**Learning**: Jangan mengasumsikan transformasi `log1p` selalu lebih baik untuk K-Means tanpa ablasi langsung.
**Next**: Jalankan full training `Exp A` & `Exp B` di Google Colab T4 GPU via `NEMROAD_Experiment_Notebook.ipynb`.
