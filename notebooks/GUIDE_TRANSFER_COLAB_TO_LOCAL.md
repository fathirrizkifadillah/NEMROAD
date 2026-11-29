# Panduan Transfer Artefak Colab & Google Drive ke Lokal (`C:\CODING\NEMROAD`)

Panduan ini merangkum alur lengkap memindahkan hasil training AI dari **Google Colab (GPU sementara)** ke **Google Drive (penyimpanan persisten)**, lalu membawanya turun ke **folder project lokal (`C:\CODING\NEMROAD`)** supaya siap dipakai aplikasi Web & FastAPI.

---

## 1. Kenapa File di Colab Harus Dipindahkan ke Google Drive Dulu?

Saat notebook berjalan di Google Colab, folder seperti `/content/NEMROAD/...` berada di **VM sementara**. Begitu runtime Colab putus, timeout, atau di-reset, semua isi `/content/` terhapus.

Oleh karena itu, pada sel akhir Phase 5 (`Cell 63`) di `NEMROAD_Experiment_Notebook_Colab_Final.ipynb`, notebook menyalin artefak penting ke Google Drive (`/content/drive/MyDrive/NEMROAD/outputs/`):

```python
if DRIVE_OUTPUT_DIR is not None:
    shutil.copytree(EXPORT_P6_DIR, DRIVE_OUTPUT_DIR / "export_phase6", dirs_exist_ok=True)
    shutil.copytree(FIGURES_DIR, DRIVE_OUTPUT_DIR / "figures", dirs_exist_ok=True)
    shutil.copytree(METRICS_DIR, DRIVE_OUTPUT_DIR / "metrics", dirs_exist_ok=True)
```

Yang **wajib dibawa ke lokal** untuk menjalankan web/API **hanyalah hasil export (`export_phase6/`) dan laporan (`metrics/`, `figures/`)**, bukan dataset mentah ber-giga-giga:
- `best.onnx` (`10.1 MB`) — Model deteksi jalan YOLO11n (`640×640`) versi ONNX cepat di CPU (`~93 ms/gambar`).
- `best.pt` (`5.3 MB`) — Checkpoint PyTorch Ultralytics asli (opsional bila nanti butuh inferensi/evaluasi PyTorch atau re-export).
- `kmeans_pipeline.joblib` (`6.5 KB`) — Pipeline clustering `raw_standard` (`k=6`) + `pca` 2D + daftar kolom fitur.
- `inference_config.json` — Konfigurasi locked threshold (`conf_threshold = 0.25`, `iou_threshold = 0.5`, mapping `D00/D10/D20/D40`, label `"No Damage Detected"`).
- `reports/metrics/*.csv` & `reports/figures/*.png` — Tabel evaluasi Phase 3–5 dan grafik dokumentasi.

---

## 2. Cara Memindahkan dari Google Drive ke Lokal (`C:\CODING\NEMROAD`)

Ada **3 cara** yang bisa lo pilih sesuai situasi:

### Cara A — Menggunakan `gdrive` CLI (Otomatis & Scriptable)
Cocok untuk mengunduh banyak file langsung lewat PowerShell tanpa klik satu per satu:

1. Cek daftar file & Folder ID di Drive:
   ```powershell
   gdrive readonly search --name-contains "NEMROAD"
   gdrive readonly ls <FOLDER_ID> --max 50
   ```
2. Lihat struktur pohon folder Drive:
   ```powershell
   gdrive readonly tree <NEMROAD_FOLDER_ID>
   ```
3. Unduh file ke folder tujuan lokal menggunakan File ID masing-masing:
   ```powershell
   gdrive readonly download <FILE_ID> --out "C:\CODING\NEMROAD\models\export_phase6\best.onnx"
   ```
   *(Tips: kalau file lokal sudah ada, unduh ke file `.downloading` dulu baru `Move-Item -Force` agar aman dan atomik).*

### Cara B — Manual lewat Browser (`drive.google.com`)
Paling sederhana kalau tanpa CLI:
1. Buka folder `MyDrive/NEMROAD/outputs/` di Google Drive.
2. Klik kanan folder `export_phase6`, `metrics`, dan `figures` -> **Download** (Google Drive otomatis membungkusnya jadi `.zip`).
3. Ekstrak hasil `.zip` ke:
   - `export_phase6\*` -> `C:\CODING\NEMROAD\models\export_phase6\`
   - `metrics\*` -> `C:\CODING\NEMROAD\reports\metrics\`
   - `figures\*` -> `C:\CODING\NEMROAD\reports\figures\`

### Cara C — Pakai `gdown` di Python/Terminal (Jika Link Dibagikan)
Jika folder/file Drive disetel *Anyone with the link*:
```bash
pip install gdown
gdown --folder https://drive.google.com/drive/folders/<FOLDER_ID> -O C:\CODING\NEMROAD\models\export_phase6
```

---

## 3. Penyesuaian Wajib Setelah Pindah ke Lokal Windows

1. **Path `configs/data.yaml`**
   - Di Colab (Linux): `/content/NEMROAD/data/processed/yolo_nemroad_multicountry`
   - Di Windows Lokal: `path: C:\CODING\NEMROAD\data\processed\yolo_nemroad_multicountry`
   *(Skrip Python di `src/` sudah memakai path relatif terhadap root project).*
2. **Jangan Campur Artefak Smoke dengan Produksi**
   - File `smoke_verification_not_production.onnx` hanya uji pipeline lokal (`2 epoch`), sehingga dipindahkan ke `models/_smoke_backup/` agar backend selalu memuat `models/export_phase6/best.onnx` hasil training penuh `60 epoch` dari Colab.
3. **Menyimpan Notebook Colab agar Sinkron**
   - Jika muncul popup `"Gagal menyimpan / Notebook telah diubah di luar sesi ini"` setelah runtime selesai, klik **Batal** -> **File -> Download -> Download .ipynb** dulu untuk backup lokal, baru pilih **Save a copy in Drive** atau timpa dengan versi tab browser yang punya output lengkap.

---

## 4. Uji Cepat Muat Artefak Secara Lokal

Setelah file berada di `C:\CODING\NEMROAD`, verifikasi bahwa `inference_config.json`, `kmeans_pipeline.joblib`, dan `best.onnx` terbaca bersih dari root project:

```powershell
cd C:\CODING\NEMROAD
python -c "import json, joblib; cfg=json.load(open('models/export_phase6/inference_config.json')); b=joblib.load('models/export_phase6/kmeans_pipeline.joblib'); print(cfg['weights'], cfg['conf_threshold'], b['preprocessing_variant'], b['feature_cols'])"
```
