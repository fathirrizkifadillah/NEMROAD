# NEMROAD Experiment Journal

### 2026-11-30 21:35 — Phase 8: 2-Class Damage + Normal Road (`Retak` / `Lubang` / `Jalan Normal`) @ 960px

**Status**: PLANNED

**Hypothesis**: Merging RDD2022 `D00+D10+D20` into `Retak` and mapping `D40` + wet/close-up external datasets (`BPID`, `Mendeley WaterPotholes`, `MultiClassRoad`, `BrazilMask`) into `Lubang` + `Retak`, while increasing inference/training resolution from `640px` to `960px` and setting explicit `optimizer="AdamW"`, will substantially improve small-object & wet-pothole recall (`D40` was 42.79% and `small <1%` recall was 31.04% in Phase 7 v2) without degrading normal-road false-positive control.

**Change**:
- Label taxonomy: 4 RDD classes (`D00, D10, D20, D40`) -> 2 target classes (`0: Retak`, `1: Lubang`) + `Jalan Normal` zero-detection status.
- Added verified public datasets: `BPID (rgymy6dwdd)`, `Multi-class Road-Surface Condition (c43y93xswd)`, `Cracks & Potholes Brazil (t576ydh9v8)` alongside `RDD2022 (India, China_MotorBike, Czech)` and `Mendeley WaterPotholes (tp95cdvgm8)`.
- Resolution & architecture: `imgsz`: `640` -> `960`; comparing `yolo11s@960` vs `yolo11m@960` with explicit `optimizer="AdamW"` and `cos_lr=True`.
- Preserved 4-class v1/v2 artifacts separately (`outputs/`, `outputs_v2/`) for study parity; v3 exports to `outputs_v3/`.

**Expected outcome**: Macro & Pothole (`Lubang`) mAP@50 and recall outperform Phase 7 v2 (`Val mAP@50 = 0.5911`, `Holdout D40 Recall = 0.4279`, `small <1% Recall = 0.3104`) cleanly on multi-domain holdout slices.

**Baseline**: Phase 7 v2 (`v2_expB_yolo11s_640` @ `640px`): Val `mAP@50 = 0.5911`, Holdout macro `mAP@50 = 0.6254`, `D40 Recall = 0.4279`, `WaterPothole Recall = 0.8354`, `small <1% Recall = 0.3104`.
