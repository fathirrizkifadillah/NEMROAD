# NEMROAD — AI-Powered Road Damage Detection & Pattern Analysis

Platform Computer Vision & Machine Learning end-to-end untuk **deteksi, klasifikasi, evaluasi, dan analisis pola kerusakan jalan berbasis citra** menggunakan **Road Damage Dataset 2022 (RDD2022 — Multi-Country: `India` + `China_MotorBike` + `Czech`)**, **Ultralytics YOLO11**, **ONNX Runtime**, **Scikit-learn**, dan **Next.js**.

> **Status Proyek Saat Ini:**
> - **Phase 1–5 (ML Pipeline & Colab T4 GPU Training):** Selesai. Artefak produksi berada di `models/export_phase6/` (`best.onnx`, `best.pt`, `kmeans_pipeline.joblib`, `inference_config.json`) dan laporan di `reports/`.
> - **Phase 6A (Frontend Next.js 16 + shadcn/ui):** Selesai di `frontend/` (siap mode UI standalone maupun terhubung API).
> - **Phase 6B (Backend FastAPI + Database):** Tahap berikutnya.

---

## Struktur Repositori

```text
NEMROAD/
├── frontend/                  # Web App Next.js 16 + Tailwind CSS v4 + shadcn/ui (Base UI)
├── configs/
│   ├── data.yaml              # Konfigurasi path dataset YOLO lokal
│   ├── data_colab.yaml        # Template path dataset YOLO di Google Colab
│   └── train_config.yaml      # Protokol controlled ablation (yolo11n@640 vs yolo11s@736)
├── src/
│   ├── preprocessing/         # Akuisisi RDD2022, EDA (Phase 1), persiapan & validasi split (Phase 2)
│   ├── detection/             # Training YOLO11, ONNX export & benchmark CPU (Phase 3)
│   ├── evaluation/            # Calibration sweep Validation & Holdout Test slice metrics (Phase 4)
│   └── clustering/            # Ablasi raw vs log1p, K-Means k=6, ARI, DBSCAN, PCA 2D (Phase 5)
├── models/
│   └── export_phase6/         # Artefak siap deploy: best.onnx, best.pt, kmeans_pipeline.joblib, inference_config.json
├── reports/
│   ├── figures/               # Grafik EDA & evaluasi Phase 2–5 (PNG)
│   └── metrics/               # Tabel CSV & ringkasan JSON terverifikasi
├── notebooks/
│   ├── NEMROAD_Experiment_Notebook_Colab_Final.ipynb  # Notebook lengkap Phase 1–5 dari Colab
│   ├── GUIDE_TRANSFER_COLAB_TO_LOCAL.md               # Panduan alur transfer Colab/Drive ke lokal
│   └── ...
├── sample_images/             # 14 foto uji representatif (Holdout Test Split) untuk tes upload web
├── experiments/               # Catatan eksperimen & ML engineering lessons
├── data/                      # Dataset RDD2022 lokal (di-ignore di Git, dibuat via src/preprocessing/)
├── .env.example               # Template environment variables
├── .gitignore
├── .gitattributes
└── requirements.txt
```

---

## Ringkasan Hasil Eksperimen Terverifikasi (Phase 1–5)

### Phase 1 & 2 — Multi-Country RDD2022 Audit & Stratified Split
- Penggabungan **`India` (7.706) + `China_MotorBike` (1.977) + `Czech` (2.829)** = **12.512 citra mentah** (`0` korup, `0` invalid bbox).
- Meningkatkan sampel anotasi resmi kelas langka **`D10` (Transverse Crack)** dari `63` kotak (India saja) menjadi **`1.396` kotak (`22,16×`)** dengan total **`11.741` kotak resmi** pada `5.555` citra `official_only`.
- Karantina `1.279` citra berlabel ekstra non-4 kelas resmi (`D43`, `D44`, `D01`, dll.).
- **Stratified MD5-Grouped Split (`seed=42`)** menjadi **`7.944` citra aktif YOLO**:
  - **Train:** `4.574` citra (`3.888` positif + `686` negatif / `15,0%`)
  - **Validation:** `1.685` citra (`834` positif + `851` negatif / `50,5%`)
  - **Test (Holdout):** `1.685` citra (`833` positif + `852` negatif / `50,6%`)

### Phase 3 — Controlled Model Comparison (Colab Tesla T4, 60 Epoch)
| Varian | Resolusi | Val Precision | Val Recall | Val mAP@50 | Val mAP@50-95 | CPU PyTorch | CPU ONNX | Status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **`exp_a_yolo11n_640`** | **640** | **0,6319** | 0,5438 | **0,5846** | 0,3125 | **131,1 ms** | **93,0 ms** | **Terpilih (`best.*`)** |
| `exp_b_yolo11s_736` | 736 | 0,6179 | **0,5515** | 0,5840 | **0,3156** | 317,9 ms | 400,0 ms | Pembanding |

### Phase 4 — Holdout Test Set Evaluation (`conf = 0,25` terkunci dari Validation)
- **Overall Test (`1.685` citra, `1.734` GT boxes):** Precision `65,88%` · Recall `57,28%` · F1 `61,28%` · **`mAP@50` `62,43%`** · `mAP@50:95` `32,53%`.
- **Per Kelas (`mAP@50`):** `D10` `74,18%` · `D20` `68,06%` · `D00` `66,50%` · `D40` `40,96%` (Recall `35,63%` — menjadi fokus limitasi utama).
- **Per Negara & Ukuran:** `China_MotorBike` (Recall `88,81%`, Precision `81,90%`) lebih tinggi dibanding `India` (Recall `41,21%`) dan `Czech` (Recall `40,74%`); recall objek besar (`>5%`) mencapai `79,02%`, sedang (`1–5%`) `54,08%`, dan kecil (`<1%`) `41,41%`.

### Phase 5 — Clustering Profil Kerusakan (`yolo_test_predictions`)
- Diterapkan pada **`861` citra test terdeteksi** (`k = 6`, `raw_standard`): **Silhouette `0,4410`**, **Calinski-Harabasz `342,9`**, **Davies-Bouldin `0,9830`**, **10-Seed ARI `0,997`**.
- Citra dengan `0` deteksi diarahkan otomatis ke **`"No Damage Detected"`** (tanpa masuk ruang K-Means).
- *Catatan:* Label cluster menggambarkan profil kemiripan fitur geometris & kelas kerusakan, bukan tingkat keparahan teknik sipil.

---

## Menjalankan Frontend Lokal

```bash
cd frontend
npm install
npm run dev
```

Buka `http://localhost:3000`. Jika URL backend berbeda dari `http://localhost:8000`, salin `frontend/.env.example` menjadi `frontend/.env.local`.

Untuk panduan transfer file model & laporan dari Google Colab/Drive ke lokal, lihat [notebooks/GUIDE_TRANSFER_COLAB_TO_LOCAL.md](notebooks/GUIDE_TRANSFER_COLAB_TO_LOCAL.md).

---

## Referensi
1. Arya, D., Maeda, H., Ghosh, S. K., Toshniwal, D., & Sekimoto, Y. (2024). *RDD2022: A multi-national image dataset for automatic road damage detection*. Geoscience Data Journal, 11(4), 846–862. https://doi.org/10.1002/gdj3.260
2. Figshare Dataset RDD2022: https://doi.org/10.6084/m9.figshare.21431547.v1
3. Ultralytics YOLO11: https://docs.ultralytics.com/tasks/detect/
4. Pedregosa, F., et al. (2011). *Scikit-learn: Machine Learning in Python*. JMLR, 12, 2825–2830.
