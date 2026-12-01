# NEMROAD — AI-Powered Road Damage Detection & Pattern Analysis

Platform Computer Vision & Machine Learning end-to-end untuk **deteksi, klasifikasi, evaluasi, dan analisis pola kerusakan jalan berbasis citra** menggunakan **Road Damage Dataset 2022 (RDD2022 — Multi-Country: `India` + `China_MotorBike` + `Czech`)**, **Ultralytics YOLO11**, **ONNX Runtime**, **Scikit-learn**, dan **Next.js**.

> **Status Proyek Saat Ini:**
> - **Phase 1–7 (ML Pipeline & Fine-Tuning `v2` WaterPothole di Colab GPU):** Selesai. Model produksi aktif adalah **`v2_expB_yolo11s_640`** di `models/export_phase6/` (`best.onnx`, `best.pt`, `kmeans_pipeline.joblib`, `inference_config.json`) dan laporan di `reports/`.
> - **Phase 6A (Frontend Next.js 16 + shadcn/ui):** Selesai di `frontend/` (Mode Sederhana `/` + Mode Lanjutan `/advance/*`).
> - **Phase 6B (Backend FastAPI + ONNX Runtime CPU + K-Means/PCA + Database):** Selesai di `backend/`.
> - **One-Command Launcher:** Jalankan backend + frontend sekaligus lewat `.\start.bat` (Windows).

---

## Struktur Repositori

```text
NEMROAD/
├── start.bat / start.ps1      # Launcher satu perintah (FastAPI :8000 + Next.js :3000)
├── frontend/                  # Web App Next.js 16 + Tailwind CSS v4 + shadcn/ui (Simple Mode + /advance)
├── backend/                   # FastAPI + ONNX Runtime CPU + K-Means/PCA + SQLAlchemy (SQLite/PostgreSQL) + Dockerfile
├── configs/
│   ├── data.yaml              # Konfigurasi path dataset YOLO lokal
│   ├── data_colab.yaml        # Template path dataset YOLO di Google Colab
│   └── train_config.yaml      # Protokol controlled ablation
├── src/
│   ├── preprocessing/         # Akuisisi RDD2022 & WaterPothole, EDA (Phase 1), split (Phase 2)
│   ├── detection/             # Training YOLO11, ONNX export & benchmark CPU (Phase 3)
│   ├── evaluation/            # Calibration sweep Validation & Holdout Test slice metrics (Phase 4)
│   └── clustering/            # Ablasi raw vs log1p, K-Means k=6, ARI, DBSCAN, PCA 2D (Phase 5)
├── models/
│   └── export_phase6/         # Artefak siap deploy: best.onnx, best.pt, kmeans_pipeline.joblib, inference_config.json
├── reports/
│   ├── figures/               # Grafik EDA & evaluasi (PNG)
│   └── metrics/               # Tabel CSV & ringkasan JSON terverifikasi
├── notebooks/
│   ├── NEMROAD_Experiment_Notebook_Colab_Final.ipynb  # Notebook Phase 1–5 (Colab)
│   ├── NEMROAD_Phase7_Finetune_WaterPothole.ipynb     # Notebook Phase 7 v2 (RDD2022 + WaterPothole)
│   ├── NEMROAD_Phase8_LubangRetakNormal.ipynb         # Eksperimen lanjutan v3 (Colab)
│   ├── NEMROAD_Phase8_Kaggle.ipynb                    # Eksperimen lanjutan v3 (Kaggle GPU)
│   └── GUIDE_TRANSFER_COLAB_TO_LOCAL.md               # Panduan transfer Colab/Drive ke lokal
├── sample_images/             # 14 foto uji representatif (Holdout Test Split)
├── experiments/               # Catatan eksperimen & ML engineering lessons
├── data/                      # Dataset lokal (di-ignore di Git)
├── .env.example               # Template environment variables
├── .gitignore
├── .gitattributes
└── requirements.txt
```

---

## Ringkasan Hasil Eksperimen Terverifikasi (Model Aktif `v2`)

### Phase 1, 2 & 7 — Multi-Country RDD2022 + WaterPothole Dataset
- Dataset dasar RDD2022 **`India` (7.706) + `China_MotorBike` (1.977) + `Czech` (2.829)** = **12.512 citra mentah** (`0` korup, `0` invalid bbox), meningkatkan sampel kelas langka **`D10`** dari `63` menjadi **`1.396` kotak (`22,16×`)**.
- **Phase 7 (`v2`):** Menambahkan dataset **`WaterPothole`** (lubang jalan kering & tergenang air) pada split train/val/test (`100` citra holdout tambahan, total **`1.785` citra holdout**).

### Phase 7 — Controlled Model Comparison `v2` (Colab GPU)
| Varian | Resolusi | Val Precision | Val Recall | Val mAP@50 | Val mAP@50-95 | CPU PyTorch | CPU ONNX | Status |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **`v2_expB_yolo11s_640`** | **640** | **0,6556** | **0,5304** | **0,5911** | **0,3200** | 281,0 ms | 298,8 ms | **Terpilih (`best.*`)** |
| `v2_expA_yolo11n_640_ft` | 640 | 0,5964 | 0,4750 | 0,5351 | 0,2798 | 136,4 ms | 191,0 ms | Pembanding |

### Holdout Test Set Evaluation `v2` (`1.785` citra, `conf = 0,30` terkunci dari Validation)
- **Macro Holdout (`mAP@50`):** **`62,54%`** (Precision `67,74%` · Recall `55,34%` · F1 `60,91%`).
- **Per Kelas (`mAP@50`):** `D10` `69,05%` · `D00` `65,46%` · `D20` `63,56%` · **`D40` `52,10%`** (naik dari `40,96%` di `v1`; Recall `D40` naik dari `35,63%` ke `42,79%`).
- **Per Slice:** `WaterPothole` (**Recall `83,54%`**, Precision `76,54%`, `Neg_FP 0,0%`) · `China_MotorBike` (Recall `82,85%`, Precision `81,06%`) · `India` (Recall `34,10%`) · `Czech` (Recall `28,03%`).
- **Per Ukuran BBox:** besar (`>5%`) Recall **`78,02%`**, sedang (`1–5%`) `46,68%`, kecil (`<1%`) `31,04%`.

### Clustering Profil Kerusakan (`yolo_test_predictions`)
- Diterapkan pada **`871` citra test terdeteksi** (`k = 6`, `raw_standard`): **10-Seed ARI `0,9988`** (`PC1 24,16%`, `PC2 20,42%`).
- Citra dengan `0` deteksi (`914` citra) diarahkan otomatis ke **`"No Damage Detected"`** (tanpa masuk ruang K-Means).
- *Catatan:* Label cluster menggambarkan profil kemiripan fitur geometris & kelas kerusakan, bukan tingkat keparahan teknik sipil.

---

## Menjalankan Aplikasi Full-Stack Lokal

### Cara Tercepat (Windows — 1 Perintah)
```powershell
.\start.bat
```
Perintah di atas otomatis menjalankan **Backend FastAPI (`http://localhost:8000`)** dan **Frontend Next.js (`http://localhost:3000`)** sekaligus (otomatis memakai mode produksi jika sudah di-build; gunakan `.\start.bat -Dev` untuk mode dev atau `.\start.bat -NoBrowser` tanpa buka browser). Tekan `Ctrl+C` untuk menghentikan keduanya secara bersih.

### Jalankan Manual (Opsional)

#### 1. Backend FastAPI (`http://localhost:8000`)
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Atau jalankan test backend:
```bash
cd backend
python -m pytest -v
```
Jika ingin memakai Docker untuk backend (tanpa PyTorch/CUDA bloat):
```bash
docker build -f backend/Dockerfile -t nemroad-backend .
docker run -p 8000:8000 nemroad-backend
```

#### 2. Frontend Next.js (`http://localhost:3000`)
```bash
cd frontend
npm install
npm run dev
```

Buka `http://localhost:3000`. Jika URL backend berbeda dari `http://localhost:8000`, salin `frontend/.env.example` menjadi `frontend/.env.local`. Untuk konfigurasi PostgreSQL pada backend, salin `backend/.env.example` menjadi `backend/.env`.

Untuk panduan transfer file model & laporan dari Google Colab/Drive ke lokal, lihat [notebooks/GUIDE_TRANSFER_COLAB_TO_LOCAL.md](notebooks/GUIDE_TRANSFER_COLAB_TO_LOCAL.md).

---

## Referensi
1. Arya, D., Maeda, H., Ghosh, S. K., Toshniwal, D., & Sekimoto, Y. (2024). *RDD2022: A multi-national image dataset for automatic road damage detection*. Geoscience Data Journal, 11(4), 846–862. https://doi.org/10.1002/gdj3.260
2. Figshare Dataset RDD2022: https://doi.org/10.6084/m9.figshare.21431547.v1
3. Ultralytics YOLO11: https://docs.ultralytics.com/tasks/detect/
4. Pedregosa, F., et al. (2011). *Scikit-learn: Machine Learning in Python*. JMLR, 12, 2825–2830.
